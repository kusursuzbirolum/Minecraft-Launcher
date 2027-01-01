/// Sıfır dış bağımlılıklı, saf Rust Windows bellek izleme, sınırlandırma, temizleme ve pencere ikonu modülü.
/// Minecraft Java sürecinin gerçek çalışma kümesini (Working Set / Görev Yöneticisi RAM) ölçer,
/// `K32EmptyWorkingSet` ile kullanılmayan bellek sayfalarını geri alır, isteğe bağlı olarak
/// `SetProcessWorkingSetSizeEx` ile RAM sınırı uygular ve oyun penceresinin hem WM_SETICON hem
/// sınıf ikonunu (`GCLP_HICON` / `GCLP_HICONSM`) Barium Launcher'ın 7 boyutlu ikonuyla değiştirir.

#[cfg(windows)]
mod win {
    use std::ffi::c_void;
    use std::mem::{size_of, zeroed};
    use std::os::windows::ffi::OsStrExt;
    use std::sync::OnceLock;

    const BARIUM_ICON_ICO: &[u8] = include_bytes!("../../icons/icon.ico");

    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const PROCESS_SET_QUOTA: u32 = 0x0100;
    const QUOTA_LIMITS_HARDWS_MAX_ENABLE: u32 = 0x0000_0004;
    const QUOTA_LIMITS_HARDWS_MAX_DISABLE: u32 = 0x0000_0008;

    const TH32CS_SNAPPROCESS: u32 = 0x0000_0002;
    const INVALID_HANDLE_VALUE: *mut c_void = -1isize as *mut c_void;

    const IMAGE_ICON: u32 = 1;
    const LR_LOADFROMFILE: u32 = 0x0010;
    const LR_DEFAULTSIZE: u32 = 0x0040;
    const WM_SETICON: u32 = 0x0080;
    const ICON_SMALL: usize = 0;
    const ICON_BIG: usize = 1;
    const GCLP_HICON: i32 = -14;
    const GCLP_HICONSM: i32 = -34;
    const GW_OWNER: u32 = 4;
    const SMTO_ABORTIFHUNG: u32 = 0x0002;

    #[repr(C)]
    struct ProcessMemoryCounters {
        cb: u32,
        page_fault_count: u32,
        peak_working_set_size: usize,
        working_set_size: usize,
        quota_peak_paged_pool_usage: usize,
        quota_paged_pool_usage: usize,
        quota_peak_non_paged_pool_usage: usize,
        quota_non_paged_pool_usage: usize,
        pagefile_usage: usize,
        peak_pagefile_usage: usize,
    }

    #[repr(C)]
    struct ProcessEntry32W {
        dw_size: u32,
        cnt_usage: u32,
        th32_process_id: u32,
        th32_default_heap_id: usize,
        th32_module_id: u32,
        cnt_threads: u32,
        th32_parent_process_id: u32,
        pc_pri_class_base: i32,
        dw_flags: u32,
        sz_exe_file: [u16; 260],
    }

    struct EnumCtx {
        target_pids: Vec<u32>,
        small_icon: isize,
        big_icon: isize,
        updated: bool,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn OpenProcess(desired_access: u32, inherit_handle: i32, process_id: u32) -> *mut c_void;
        fn CloseHandle(handle: *mut c_void) -> i32;
        fn GetCurrentProcess() -> *mut c_void;
        fn K32GetProcessMemoryInfo(
            process: *mut c_void,
            counters: *mut ProcessMemoryCounters,
            cb: u32,
        ) -> i32;
        fn K32EmptyWorkingSet(process: *mut c_void) -> i32;
        fn SetProcessWorkingSetSizeEx(
            process: *mut c_void,
            min_working_set_size: usize,
            max_working_set_size: usize,
            flags: u32,
        ) -> i32;
        fn CreateToolhelp32Snapshot(flags: u32, pid: u32) -> *mut c_void;
        fn Process32FirstW(snapshot: *mut c_void, entry: *mut ProcessEntry32W) -> i32;
        fn Process32NextW(snapshot: *mut c_void, entry: *mut ProcessEntry32W) -> i32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn EnumWindows(
            enum_func: unsafe extern "system" fn(*mut c_void, isize) -> i32,
            lparam: isize,
        ) -> i32;
        fn GetWindowThreadProcessId(hwnd: *mut c_void, process_id: *mut u32) -> u32;
        fn IsWindowVisible(hwnd: *mut c_void) -> i32;
        fn GetWindow(hwnd: *mut c_void, cmd: u32) -> *mut c_void;
        fn LoadImageW(
            hinst: *mut c_void,
            name: *const u16,
            img_type: u32,
            cx: i32,
            cy: i32,
            load: u32,
        ) -> *mut c_void;
        fn SendMessageTimeoutW(
            hwnd: *mut c_void,
            msg: u32,
            wparam: usize,
            lparam: isize,
            flags: u32,
            timeout_ms: u32,
            result: *mut usize,
        ) -> isize;
        #[cfg(target_pointer_width = "64")]
        fn SetClassLongPtrW(hwnd: *mut c_void, index: i32, new_long: isize) -> usize;
        #[cfg(target_pointer_width = "32")]
        fn SetClassLongW(hwnd: *mut c_void, index: i32, new_long: i32) -> u32;
    }

    fn collect_pid_tree(root_pid: u32) -> Vec<u32> {
        let mut pids = vec![root_pid];
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snap.is_null() || snap == INVALID_HANDLE_VALUE {
                return pids;
            }
            let mut pairs: Vec<(u32, u32)> = Vec::new();
            let mut entry: ProcessEntry32W = zeroed();
            entry.dw_size = size_of::<ProcessEntry32W>() as u32;
            if Process32FirstW(snap, &mut entry) != 0 {
                loop {
                    pairs.push((entry.th32_process_id, entry.th32_parent_process_id));
                    if Process32NextW(snap, &mut entry) == 0 {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snap);

            let mut idx = 0;
            while idx < pids.len() && pids.len() < 32 {
                let cur = pids[idx];
                idx += 1;
                for &(child, parent) in &pairs {
                    if parent == cur && !pids.contains(&child) {
                        pids.push(child);
                    }
                }
            }
        }
        pids
    }

    fn read_ws_mb(handle: *mut c_void) -> Option<u32> {
        unsafe {
            let mut pmc: ProcessMemoryCounters = zeroed();
            pmc.cb = size_of::<ProcessMemoryCounters>() as u32;
            if K32GetProcessMemoryInfo(handle, &mut pmc, pmc.cb) != 0 {
                Some((pmc.working_set_size / (1024 * 1024)) as u32)
            } else {
                None
            }
        }
    }

    fn cached_barium_icons() -> Option<(isize, isize)> {
        static ICONS: OnceLock<(usize, usize)> = OnceLock::new();
        let pair = ICONS.get_or_init(|| {
            // Sürümlü dosya adı: eski 3 karelik önbellek ikonunun yeniden okunmasını önler.
            let ico_path = std::env::temp_dir().join("barium-launcher-icon-v2.ico");
            let needs_write = std::fs::metadata(&ico_path)
                .map(|m| m.len() != BARIUM_ICON_ICO.len() as u64)
                .unwrap_or(true);
            if needs_write {
                let _ = std::fs::write(&ico_path, BARIUM_ICON_ICO);
            }
            let wide: Vec<u16> = ico_path
                .as_os_str()
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            unsafe {
                let mut small = LoadImageW(
                    std::ptr::null_mut(),
                    wide.as_ptr(),
                    IMAGE_ICON,
                    16,
                    16,
                    LR_LOADFROMFILE,
                );
                let mut big = LoadImageW(
                    std::ptr::null_mut(),
                    wide.as_ptr(),
                    IMAGE_ICON,
                    48,
                    48,
                    LR_LOADFROMFILE,
                );
                if big.is_null() {
                    big = LoadImageW(
                        std::ptr::null_mut(),
                        wide.as_ptr(),
                        IMAGE_ICON,
                        32,
                        32,
                        LR_LOADFROMFILE,
                    );
                }
                if small.is_null() {
                    small = LoadImageW(
                        std::ptr::null_mut(),
                        wide.as_ptr(),
                        IMAGE_ICON,
                        0,
                        0,
                        LR_LOADFROMFILE | LR_DEFAULTSIZE,
                    );
                }
                if big.is_null() {
                    big = small;
                }
                (small as usize, big as usize)
            }
        });
        if pair.0 == 0 && pair.1 == 0 {
            None
        } else {
            Some((pair.0 as isize, pair.1 as isize))
        }
    }

    unsafe fn set_class_icon(hwnd: *mut c_void, index: i32, icon: isize) {
        #[cfg(target_pointer_width = "64")]
        {
            let _ = SetClassLongPtrW(hwnd, index, icon);
        }
        #[cfg(target_pointer_width = "32")]
        {
            let _ = SetClassLongW(hwnd, index, icon as i32);
        }
    }

    unsafe extern "system" fn enum_windows_cb(hwnd: *mut c_void, lparam: isize) -> i32 {
        let ctx = &mut *(lparam as *mut EnumCtx);
        let mut win_pid: u32 = 0;
        let _ = GetWindowThreadProcessId(hwnd, &mut win_pid);
        if ctx.target_pids.contains(&win_pid)
            && IsWindowVisible(hwnd) != 0
            && GetWindow(hwnd, GW_OWNER).is_null()
        {
            let mut dummy: usize = 0;
            if ctx.small_icon != 0 {
                set_class_icon(hwnd, GCLP_HICONSM, ctx.small_icon);
                let _ = SendMessageTimeoutW(
                    hwnd,
                    WM_SETICON,
                    ICON_SMALL,
                    ctx.small_icon,
                    SMTO_ABORTIFHUNG,
                    250,
                    &mut dummy,
                );
            }
            if ctx.big_icon != 0 {
                set_class_icon(hwnd, GCLP_HICON, ctx.big_icon);
                let _ = SendMessageTimeoutW(
                    hwnd,
                    WM_SETICON,
                    ICON_BIG,
                    ctx.big_icon,
                    SMTO_ABORTIFHUNG,
                    250,
                    &mut dummy,
                );
            }
            ctx.updated = true;
        }
        1
    }

    pub fn apply_window_icon(pid: u32) -> bool {
        let Some((small_icon, big_icon)) = cached_barium_icons() else {
            return false;
        };
        let mut ctx = EnumCtx {
            target_pids: collect_pid_tree(pid),
            small_icon,
            big_icon,
            updated: false,
        };
        unsafe {
            let _ = EnumWindows(enum_windows_cb, &mut ctx as *mut EnumCtx as isize);
        }
        ctx.updated
    }

    pub fn get_ram_mb(pid: u32) -> Option<u32> {
        unsafe {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if handle.is_null() {
                return None;
            }
            let mb = read_ws_mb(handle);
            let _ = CloseHandle(handle);
            mb
        }
    }

    pub fn trim_ram_mb(pid: u32) -> Option<(u32, u32)> {
        unsafe {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA, 0, pid);
            if handle.is_null() {
                return None;
            }
            let before = read_ws_mb(handle).unwrap_or(0);
            let _ = K32EmptyWorkingSet(handle);
            let after = read_ws_mb(handle).unwrap_or(before);
            let _ = CloseHandle(handle);
            Some((before, after))
        }
    }

    pub fn trim_self_mb() -> Option<(u32, u32)> {
        unsafe {
            let handle = GetCurrentProcess();
            let before = read_ws_mb(handle).unwrap_or(0);
            let _ = K32EmptyWorkingSet(handle);
            let after = read_ws_mb(handle).unwrap_or(before);
            Some((before, after))
        }
    }

    pub fn apply_ws_cap_mb(pid: u32, max_mb: u32, hard_cap: bool) -> bool {
        unsafe {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA, 0, pid);
            if handle.is_null() {
                return false;
            }
            let max_bytes = (max_mb.max(256) as usize) * 1024 * 1024;
            let min_bytes = 32usize * 1024 * 1024;
            let flags = if hard_cap {
                QUOTA_LIMITS_HARDWS_MAX_ENABLE
            } else {
                QUOTA_LIMITS_HARDWS_MAX_DISABLE
            };
            let ok = SetProcessWorkingSetSizeEx(handle, min_bytes, max_bytes, flags) != 0;
            let _ = K32EmptyWorkingSet(handle);
            let _ = CloseHandle(handle);
            ok
        }
    }
}

pub fn get_process_ram_mb(pid: u32) -> Option<u32> {
    #[cfg(windows)]
    {
        win::get_ram_mb(pid)
    }
    #[cfg(not(windows))]
    {
        let _ = pid;
        None
    }
}

pub fn trim_process_ram_mb(pid: u32) -> Option<(u32, u32)> {
    #[cfg(windows)]
    {
        win::trim_ram_mb(pid)
    }
    #[cfg(not(windows))]
    {
        let _ = pid;
        None
    }
}

pub fn trim_current_process_ram_mb() -> Option<(u32, u32)> {
    #[cfg(windows)]
    {
        win::trim_self_mb()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

pub fn apply_working_set_cap_mb(pid: u32, max_mb: u32, hard_cap: bool) -> bool {
    #[cfg(windows)]
    {
        win::apply_ws_cap_mb(pid, max_mb, hard_cap)
    }
    #[cfg(not(windows))]
    {
        let _ = (pid, max_mb, hard_cap);
        false
    }
}

pub fn apply_barium_window_icon(pid: u32) -> bool {
    #[cfg(windows)]
    {
        win::apply_window_icon(pid)
    }
    #[cfg(not(windows))]
    {
        let _ = pid;
        false
    }
}
