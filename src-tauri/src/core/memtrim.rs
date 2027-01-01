/// Sıfır dış bağımlılıklı, saf Rust Windows bellek izleme, sınırlandırma ve temizleme modülü.
/// Minecraft Java sürecinin gerçek çalışma kümesini (Working Set / Görev Yöneticisi RAM) ölçer,
/// `K32EmptyWorkingSet` ile kullanılmayan bellek sayfalarını geri alır ve isteğe bağlı olarak
/// `SetProcessWorkingSetSizeEx` ile işletim sistemi düzeyinde RAM sınırı uygular.

#[cfg(windows)]
mod win {
    use std::ffi::c_void;
    use std::mem::{size_of, zeroed};

    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const PROCESS_SET_QUOTA: u32 = 0x0100;
    const QUOTA_LIMITS_HARDWS_MAX_ENABLE: u32 = 0x0000_0004;
    const QUOTA_LIMITS_HARDWS_MAX_DISABLE: u32 = 0x0000_0008;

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
