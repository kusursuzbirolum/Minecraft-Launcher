use crate::core::discord::DiscordRpc;
use crate::core::memtrim::{
    apply_barium_window_icon, apply_working_set_cap_mb, get_process_ram_mb,
    trim_current_process_ram_mb, trim_process_ram_mb,
};
use crate::error::{LauncherError, Result};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeSnapshot {
    pub profile_id: Option<String>,
    pub state: String,
    pub progress: u8,
    pub stage_label: String,
    pub game_ram_mb: Option<u32>,
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
pub struct MemTuneConfig {
    pub auto_trim_ram: bool,
    pub ram_target_mb: u32,
    pub hard_ws_cap: bool,
}

impl Default for MemTuneConfig {
    fn default() -> Self {
        Self {
            auto_trim_ram: false,
            ram_target_mb: 500,
            hard_ws_cap: false,
        }
    }
}

#[derive(Clone, Default)]
pub struct ProcessManager {
    active: Arc<Mutex<HashMap<String, Child>>>,
    pids: Arc<Mutex<HashMap<String, u32>>>,
    preparing: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    last_errors: Arc<Mutex<HashMap<String, String>>>,
    status: Arc<Mutex<Option<RuntimeSnapshot>>>,
}

impl ProcessManager {
    pub async fn begin_prepare(&self, profile_id: &str) -> Result<Arc<AtomicBool>> {
        if self.active.lock().await.contains_key(profile_id) {
            return Err(LauncherError::Process("Bu profil zaten çalışıyor.".into()));
        }
        let mut prep = self.preparing.lock().await;
        if prep.contains_key(profile_id) {
            return Err(LauncherError::Process(
                "Bu profil zaten hazırlanıyor. İptal edip tekrar deneyebilirsin.".into(),
            ));
        }
        let cancel = Arc::new(AtomicBool::new(false));
        prep.insert(profile_id.to_string(), cancel.clone());
        self.last_errors.lock().await.remove(profile_id);
        *self.status.lock().await = Some(RuntimeSnapshot {
            profile_id: Some(profile_id.to_string()),
            state: "preparing".into(),
            progress: 5,
            stage_label: "Profil ve hesap doğrulanıyor...".into(),
            game_ram_mb: None,
            error: None,
        });
        Ok(cancel)
    }

    pub async fn set_stage(&self, profile_id: &str, progress: u8, label: &str) {
        *self.status.lock().await = Some(RuntimeSnapshot {
            profile_id: Some(profile_id.to_string()),
            state: "preparing".into(),
            progress,
            stage_label: label.to_string(),
            game_ram_mb: None,
            error: None,
        });
    }

    pub async fn set_failed(&self, profile_id: &str, error: String) {
        *self.status.lock().await = Some(RuntimeSnapshot {
            profile_id: Some(profile_id.to_string()),
            state: "failed".into(),
            progress: 0,
            stage_label: String::new(),
            game_ram_mb: None,
            error: Some(error),
        });
    }

    pub async fn set_idle(&self) {
        *self.status.lock().await = Some(RuntimeSnapshot {
            profile_id: None,
            state: "idle".into(),
            progress: 0,
            stage_label: String::new(),
            game_ram_mb: None,
            error: None,
        });
    }

    pub async fn finish_prepare(&self, profile_id: &str) {
        self.preparing.lock().await.remove(profile_id);
    }

    pub async fn running_profiles(&self) -> Vec<String> {
        self.active.lock().await.keys().cloned().collect()
    }

    pub async fn preparing_profiles(&self) -> Vec<String> {
        self.preparing.lock().await.keys().cloned().collect()
    }

    pub async fn snapshot(&self) -> RuntimeSnapshot {
        let active_pids: Vec<(String, u32)> = self
            .pids
            .lock()
            .await
            .iter()
            .map(|(k, v)| (k.clone(), *v))
            .collect();

        if let Some((pid_key, os_pid)) = active_pids.first() {
            let pid_num = *os_pid;
            let ram = tokio::task::spawn_blocking(move || get_process_ram_mb(pid_num))
                .await
                .ok()
                .flatten();
            return RuntimeSnapshot {
                profile_id: Some(pid_key.clone()),
                state: "running".into(),
                progress: 100,
                stage_label: "Minecraft çalışıyor".into(),
                game_ram_mb: ram,
                error: None,
            };
        }

        if let Some(st) = self.status.lock().await.clone() {
            return st;
        }

        RuntimeSnapshot {
            profile_id: None,
            state: "idle".into(),
            progress: 0,
            stage_label: String::new(),
            game_ram_mb: None,
            error: None,
        }
    }

    pub async fn trim_ram(&self, profile_id: Option<&str>) -> Option<(u32, u32)> {
        let target_pid = {
            let map = self.pids.lock().await;
            if let Some(key) = profile_id {
                map.get(key).copied()
            } else {
                map.values().next().copied()
            }
        }?;
        tokio::task::spawn_blocking(move || {
            let _ = trim_current_process_ram_mb();
            trim_process_ram_mb(target_pid)
        })
        .await
        .ok()
        .flatten()
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn spawn_game(
        &self,
        app: AppHandle,
        discord: DiscordRpc,
        profile_id: String,
        java_bin: PathBuf,
        game_dir: PathBuf,
        args: Vec<String>,
        mem_tune: MemTuneConfig,
    ) -> Result<()> {
        if self.active.lock().await.contains_key(&profile_id) {
            return Err(LauncherError::Process("Bu profil zaten çalışıyor.".into()));
        }

        let mut cmd = Command::new(&java_bin);
        cmd.args(&args)
            .current_dir(&game_dir)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(windows)]
        {
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| LauncherError::Process(format!("Java başlatılamadı: {e}")))?;

        let os_pid = child.id();
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        self.active.lock().await.insert(profile_id.clone(), child);
        if let Some(p) = os_pid {
            self.pids.lock().await.insert(profile_id.clone(), p);
        }
        *self.status.lock().await = Some(RuntimeSnapshot {
            profile_id: Some(profile_id.clone()),
            state: "running".into(),
            progress: 100,
            stage_label: "Minecraft çalışıyor".into(),
            game_ram_mb: os_pid.and_then(get_process_ram_mb),
            error: None,
        });
        let _ = app.emit(
            "game-state",
            serde_json::json!({ "profileId": &profile_id, "state": "running" }),
        );

        let err_ref = self.last_errors.clone();

        if let Some(out) = stdout {
            let app_c = app.clone();
            let pid = profile_id.clone();
            let err_c = err_ref.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::with_capacity(4096, out).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    if line.trim().is_empty() {
                        continue;
                    }
                    let is_oom = line.contains("OutOfMemoryError");
                    let is_err = is_oom
                        || line.contains("/ERROR]")
                        || line.contains("Exception")
                        || line.contains("Error:")
                        || line.contains("Crash report");
                    if is_oom {
                        err_c.lock().await.insert(
                            pid.clone(),
                            "Bellek yetersiz (OutOfMemoryError). RAM hedefini 640–768 MB yapabilir veya FerriteCore/Lithium/Sodium kurabilirsin.".into(),
                        );
                    } else if is_err && !line.contains("UncaughtExceptionHandler") {
                        err_c.lock().await.entry(pid.clone()).or_insert_with(|| line.clone());
                    }
                    let _ = app_c.emit(
                        "game-log",
                        serde_json::json!({
                            "profileId": &pid,
                            "level": if is_err { "error" } else { "info" },
                            "line": line
                        }),
                    );
                }
            });
        }

        if let Some(err) = stderr {
            let app_c = app.clone();
            let pid = profile_id.clone();
            let err_c = err_ref.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::with_capacity(4096, err).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let trimmed = line.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    if trimmed.contains("OutOfMemoryError") {
                        err_c.lock().await.insert(
                            pid.clone(),
                            "Bellek yetersiz (OutOfMemoryError). RAM hedefini 640–768 MB yapabilir veya FerriteCore/Lithium/Sodium kurabilirsin.".into(),
                        );
                    } else if !trimmed.contains("UncaughtExceptionHandler") {
                        err_c.lock().await.entry(pid.clone()).or_insert_with(|| trimmed.to_string());
                    }
                    let _ = app_c.emit(
                        "game-log",
                        serde_json::json!({ "profileId": &pid, "level": "warn", "line": line }),
                    );
                }
            });
        }

        let map_ref = self.active.clone();
        let pids_ref = self.pids.clone();
        let status_ref = self.status.clone();
        let err_exit = self.last_errors.clone();
        let app_exit = app.clone();
        let pid_exit = profile_id.clone();
        tokio::spawn(async move {
            let mut ticks: u32 = 0;
            let mut cap_applied = false;
            let mut self_trimmed = false;
            let mut last_trim_tick: u32 = 0;
            let target_mb = mem_tune.ram_target_mb.max(384);
            // Sadece gerçek bellek taşmasında (hedefin +64 MB üstünde) acil sıkıştırma yap.
            let emergency_mb = target_mb.saturating_add(64);

            loop {
                let sleep_ms = if ticks < 40 { 250 } else { 1000 };
                ticks = ticks.saturating_add(1);
                tokio::time::sleep(std::time::Duration::from_millis(sleep_ms)).await;

                // Minecraft penceresi açılana kadar hızlı, sonra kaynak yükleme / fullscreen sonrası
                // GLFW ikonu sıfırlarsa anında geri yüklemek için hafif WM_GETICON kontrolü yap.
                let should_check_icon = (ticks <= 40 && ticks % 4 == 0)
                    || (ticks > 40 && ticks <= 220 && ticks % 2 == 0)
                    || (ticks > 220 && ticks % 5 == 0);
                if should_check_icon {
                    if let Some(raw_pid) = os_pid {
                        let _ = tokio::task::spawn_blocking(move || {
                            apply_barium_window_icon(raw_pid)
                        })
                        .await;
                    }
                }

                // Launcher'ın kendi RAM'ini oyun açıldıktan ~4 sn sonra bir kez küçült
                if !self_trimmed && ticks >= 16 {
                    self_trimmed = true;
                    let _ = tokio::task::spawn_blocking(trim_current_process_ram_mb).await;
                }

                // İsteğe bağlı sert OS Working Set sınırı (~9 sn sonra, ilk yükleme geçince uygula)
                if mem_tune.hard_ws_cap && !cap_applied && ticks >= 36 {
                    cap_applied = true;
                    if let Some(raw_pid) = os_pid {
                        let _ = tokio::task::spawn_blocking(move || {
                            apply_working_set_cap_mb(raw_pid, target_mb, true)
                        })
                        .await;
                    }
                }

                // Acil durum odaklı RAM sıkıştırma: körü körüne 20 sn'de bir EmptyWorkingSet çağırmak
                // aktif OpenGL/chunk sayfalarını diske atıp ciddi FPS drop (page fault) oluşturur.
                if mem_tune.auto_trim_ram && ticks >= 60 && ticks.saturating_sub(last_trim_tick) >= 45 {
                    if let Some(raw_pid) = os_pid {
                        let trimmed = tokio::task::spawn_blocking(move || {
                            let cur = get_process_ram_mb(raw_pid).unwrap_or(0);
                            if cur >= emergency_mb {
                                let _ = trim_process_ram_mb(raw_pid);
                                true
                            } else {
                                false
                            }
                        })
                        .await
                        .unwrap_or(false);
                        if trimmed {
                            last_trim_tick = ticks;
                        }
                    }
                }

                let mut guard = map_ref.lock().await;
                match guard.get_mut(&pid_exit) {
                    Some(child) => match child.try_wait() {
                        Ok(Some(status)) => {
                            guard.remove(&pid_exit);
                            pids_ref.lock().await.remove(&pid_exit);
                            drop(guard);
                            discord.clear().await;
                            let code = status.code();
                            let failed = code.map(|c| c != 0).unwrap_or(false);
                            let last_err = err_exit.lock().await.remove(&pid_exit);
                            *status_ref.lock().await = Some(RuntimeSnapshot {
                                profile_id: Some(pid_exit.clone()),
                                state: if failed { "failed".into() } else { "idle".into() },
                                progress: 0,
                                stage_label: String::new(),
                                game_ram_mb: None,
                                error: if failed { last_err.clone() } else { None },
                            });
                            let _ = app_exit.emit(
                                "game-state",
                                serde_json::json!({
                                    "profileId": &pid_exit,
                                    "state": if failed { "failed" } else { "stopped" },
                                    "exitCode": code,
                                    "error": if failed { last_err } else { None },
                                }),
                            );
                            break;
                        }
                        Ok(None) => continue,
                        Err(_) => {
                            guard.remove(&pid_exit);
                            pids_ref.lock().await.remove(&pid_exit);
                            drop(guard);
                            discord.clear().await;
                            *status_ref.lock().await = None;
                            let _ = app_exit.emit(
                                "game-state",
                                serde_json::json!({ "profileId": &pid_exit, "state": "stopped" }),
                            );
                            break;
                        }
                    },
                    None => {
                        pids_ref.lock().await.remove(&pid_exit);
                        drop(guard);
                        discord.clear().await;
                        break;
                    }
                }
            }
        });

        Ok(())
    }

    pub async fn stop_game(&self, profile_id: &str) -> Result<bool> {
        let mut cancelled = false;
        if let Some(flag) = self.preparing.lock().await.get(profile_id) {
            flag.store(true, Ordering::Relaxed);
            cancelled = true;
        }
        self.pids.lock().await.remove(profile_id);
        let mut guard = self.active.lock().await;
        if let Some(mut child) = guard.remove(profile_id) {
            let _ = child.kill().await;
            self.set_idle().await;
            return Ok(true);
        }
        if cancelled {
            self.set_idle().await;
        }
        Ok(cancelled)
    }
}

/// Toplam Görev Yöneticisi RAM kullanımını (Heap + Metaspace + CodeCache + DirectBuffer + Thread Stack + jemalloc)
/// agresif biçimde düşüren saf Rust JVM bayrak üreticisi.
pub fn build_gc_flags(
    min_ram_mb: u32,
    max_ram_mb: u32,
    preset: &str,
    low_jit_mem: bool,
) -> Vec<String> {
    if preset == "ultra500" || (preset == "lowmem" && max_ram_mb <= 576) {
        // SerialGC (tek iş parçacıklı stop-the-world) ve SoftRefLRUPolicyMSPerMB=0 ciddi FPS düşüşüne
        // yol açtığı için düşük duraklamalı, küçük bölgeli (1M) G1GC kullanılır.
        let heap_max = if max_ram_mb <= 512 {
            448.min(max_ram_mb.max(384))
        } else {
            max_ram_mb.saturating_sub(128).max(448)
        };
        let heap_min = min_ram_mb.min(128).min(heap_max);

        let mut flags = vec![
            format!("-Xms{}M", heap_min),
            format!("-Xmx{}M", heap_max),
            "-XX:+UnlockExperimentalVMOptions".into(),
            "-XX:+UseG1GC".into(),
            "-XX:G1HeapRegionSize=1M".into(),
            "-XX:G1NewSizePercent=15".into(),
            "-XX:G1MaxNewSizePercent=30".into(),
            "-XX:G1ReservePercent=10".into(),
            "-XX:InitiatingHeapOccupancyPercent=35".into(),
            "-XX:MaxGCPauseMillis=25".into(),
            "-XX:+ParallelRefProcEnabled".into(),
            "-XX:+UseCompressedOops".into(),
            "-XX:-UsePerfData".into(),
            "-XX:MinHeapFreeRatio=15".into(),
            "-XX:MaxHeapFreeRatio=35".into(),
            "-XX:SoftRefLRUPolicyMSPerMB=50".into(),
            "-XX:ReservedCodeCacheSize=96M".into(),
            "-XX:MaxMetaspaceSize=256M".into(),
            "-Dlog4j2.formatMsgNoLookups=true".into(),
            "-Dsun.stdout.encoding=UTF-8".into(),
        ];
        if low_jit_mem {
            // İsteğe bağlı C1-only JIT modu (FPS düşürebilir, varsayılan kapalı)
            flags.push("-XX:TieredStopAtLevel=1".into());
        }
        return flags;
    }

    let clamped_min = min_ram_mb.min(max_ram_mb);
    let mut flags = vec![
        format!("-Xms{}M", clamped_min),
        format!("-Xmx{}M", max_ram_mb),
        "-Dlog4j2.formatMsgNoLookups=true".to_string(),
        "-Dsun.stdout.encoding=UTF-8".to_string(),
        "-XX:+UnlockExperimentalVMOptions".to_string(),
    ];

    match preset {
        "lowmem" => flags.extend([
            "-XX:+UseG1GC".into(),
            "-XX:G1HeapRegionSize=2M".into(),
            "-XX:G1NewSizePercent=15".into(),
            "-XX:G1MaxNewSizePercent=30".into(),
            "-XX:G1ReservePercent=10".into(),
            "-XX:InitiatingHeapOccupancyPercent=25".into(),
            "-XX:MaxGCPauseMillis=50".into(),
            "-XX:+UseStringDeduplication".into(),
            "-XX:SoftRefLRUPolicyMSPerMB=50".into(),
            "-XX:MinHeapFreeRatio=15".into(),
            "-XX:MaxHeapFreeRatio=35".into(),
            "-XX:ReservedCodeCacheSize=96M".into(),
            "-XX:MaxMetaspaceSize=256M".into(),
            "-XX:+DisableExplicitGC".into(),
            "-XX:+ParallelRefProcEnabled".into(),
        ]),
        "zgc" => flags.extend([
            "-XX:+UseZGC".into(),
            "-XX:+ZGenerational".into(),
        ]),
        "aikar" => flags.extend([
            "-XX:+UseG1GC".into(),
            "-XX:+ParallelRefProcEnabled".into(),
            "-XX:MaxGCPauseMillis=200".into(),
            "-XX:+DisableExplicitGC".into(),
            "-XX:G1NewSizePercent=30".into(),
            "-XX:G1MaxNewSizePercent=40".into(),
        ]),
        "shenandoah" => flags.extend([
            "-XX:+UseShenandoahGC".into(),
            "-XX:ShenandoahGCHeuristics=adaptive".into(),
        ]),
        _ => {}
    }

    flags
}

pub fn join_classpath(paths: &[PathBuf], client_jar: &Path) -> String {
    let sep = if cfg!(windows) { ";" } else { ":" };
    let mut all: Vec<String> = paths
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect();
    all.push(client_jar.to_string_lossy().to_string());
    all.join(sep)
}
