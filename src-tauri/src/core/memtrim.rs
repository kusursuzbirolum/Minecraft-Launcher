/// Sıfır dış bağımlılıklı, saf Rust Windows bellek izleme, sınırlandırma, temizleme ve pencere ikonu modülü.
/// Minecraft Java sürecinin gerçek çalışma kümesini (Working Set / Görev Yöneticisi RAM) ölçer,
/// `K32EmptyWorkingSet` ile kullanılmayan bellek sayfalarını geri alır, isteğe bağlı olarak
/// `SetProcessWorkingSetSizeEx` ile RAM sınırı uygular ve oyun penceresinin ikonunu
/// Barium Launcher'ın ikonuyla (`icons/icon.ico`) değiştirir.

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

    const IMAGE_ICON: u32 = 1;
    const LR_LOADFROMFILE: u32 = 0x0010;
    const LR_DEFAULTSIZE: u32 = 0x0040;
    const WM_SETICON: u32 = 0x0080;
    const ICON_SMALL: usize = 0;
    const ICON_BIG: usize = 1;
    const GW_OWNER: u32 = 4;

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

    struct EnumCtx {
        target_pid: u32,
        small_icon: isize,
        big_icon: isize,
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
        fn SendMessageW(hwnd: *mut c_void, msg: u32, wparam: usize, lparam: isize) -> isize;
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
            let ico_path = std::env::temp_dir().join("barium-launcher-icon.ico");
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
                let mut small =
                    LoadImageW(std::ptr::null_mut(), wide.as_ptr(), IMAGE_ICON, 16, 16, LR_LOADFROMFILE);
                let mut big =
                    LoadImageW(std::ptr::null_mut(), wide.as_ptr(), IMAGE_ICON, 32, 32, LR_LOADFROMFILE);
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

    unsafe extern "system" fn enum_windows_cb(hwnd: *mut c_void, lparam: isize) -> i32 {
        let ctx = &*(lparam as *const EnumCtx);
        let mut win_pid: u32 = 0;
        let _ = GetWindowThreadProcessId(hwnd, &mut win_pid);
        if win_pid == ctx.target_pid && IsWindowVisible(hwnd) != 0 && GetWindow(hwnd, GW_OWNER).is_null() {
            if ctx.small_icon != 0 {
                let _ = SendMessageW(hwnd, WM_SETICON, ICON_SMALL, ctx.small_icon);
            }
            if ctx.big_icon != 0 {
                let _ = SendMessageW(hwnd, WM_SETICON, ICON_BIG, ctx.big_icon);
            }
        }
        1
    }

    pub fn apply_window_icon(pid: u32) {
        let Some((small_icon, big_icon)) = cached_barium_icons() else {
            return;
        };
        let ctx = EnumCtx {
            target_pid: pid,
            small_icon,
            big_icon,
        };
        unsafe {
            let _ = EnumWindows(enum_windows_cb, &ctx as *const EnumCtx as isize);
        }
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

pub fn apply_barium_window_icon(pid: u32) {
    #[cfg(windows)]
    {
        win::apply_window_icon(pid);
    }
    #[cfg(not(windows))]
    {
        let _ = pid;
    }
}
