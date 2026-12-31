use crate::core::discord::DiscordRpc;
use crate::error::{LauncherError, Result};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

#[derive(Clone, Default)]
pub struct ProcessManager {
    active: Arc<Mutex<HashMap<String, Child>>>,
    preparing: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    last_errors: Arc<Mutex<HashMap<String, String>>>,
}

impl ProcessManager {
    /// Başlatma işlemini tekil olarak kaydeder ve iptal bayrağını döner.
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
        Ok(cancel)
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

    pub async fn spawn_game(
        &self,
        app: AppHandle,
        discord: DiscordRpc,
        profile_id: String,
        java_bin: PathBuf,
        game_dir: PathBuf,
        args: Vec<String>,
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

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        self.active.lock().await.insert(profile_id.clone(), child);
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
                    let is_err = line.contains("/ERROR]")
                        || line.contains("Exception")
                        || line.contains("Error:")
                        || line.contains("Crash report");
                    if is_err {
                        err_c.lock().await.insert(pid.clone(), line.clone());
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
                    if !trimmed.is_empty() {
                        err_c.lock().await.insert(pid.clone(), trimmed.to_string());
                    }
                    let _ = app_c.emit(
                        "game-log",
                        serde_json::json!({ "profileId": &pid, "level": "warn", "line": line }),
                    );
                }
            });
        }

        let map_ref = self.active.clone();
        let err_exit = self.last_errors.clone();
        let app_exit = app.clone();
        let pid_exit = profile_id.clone();
        tokio::spawn(async move {
            let mut ticks: u32 = 0;
            loop {
                // İlk 10 saniyede hızlı çökme tespiti (250ms), sonrasında düşük CPU (800ms)
                let sleep_ms = if ticks < 40 { 250 } else { 800 };
                ticks = ticks.saturating_add(1);
                tokio::time::sleep(std::time::Duration::from_millis(sleep_ms)).await;

                let mut guard = map_ref.lock().await;
                match guard.get_mut(&pid_exit) {
                    Some(child) => match child.try_wait() {
                        Ok(Some(status)) => {
                            guard.remove(&pid_exit);
                            drop(guard);
                            discord.clear().await;
                            let code = status.code();
                            let failed = code.map(|c| c != 0).unwrap_or(false);
                            let last_err = err_exit.lock().await.remove(&pid_exit);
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
                            drop(guard);
                            discord.clear().await;
                            let _ = app_exit.emit(
                                "game-state",
                                serde_json::json!({ "profileId": &pid_exit, "state": "stopped" }),
                            );
                            break;
                        }
                    },
                    None => {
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
        let mut guard = self.active.lock().await;
        if let Some(mut child) = guard.remove(profile_id) {
            let _ = child.kill().await;
            return Ok(true);
        }
        Ok(cancelled)
    }
}

/// Ultra düşük RAM ve hızlı açılış odaklı JVM bayrakları.
pub fn build_gc_flags(min_ram_mb: u32, max_ram_mb: u32, preset: &str) -> Vec<String> {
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
            "-XX:SoftRefLRUPolicyMSPerMB=0".into(),
            "-XX:MinHeapFreeRatio=5".into(),
            "-XX:MaxHeapFreeRatio=15".into(),
            "-XX:ReservedCodeCacheSize=128M".into(),
            "-XX:MaxMetaspaceSize=320M".into(),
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
