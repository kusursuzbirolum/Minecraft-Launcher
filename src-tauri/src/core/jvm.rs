use crate::core::discord::DiscordRpc;
use crate::error::{LauncherError, Result};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

#[derive(Clone, Default)]
pub struct ProcessManager {
    active: Arc<Mutex<HashMap<String, Child>>>,
}

impl ProcessManager {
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

        if let Some(out) = stdout {
            let app_c = app.clone();
            let pid = profile_id.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::with_capacity(4096, out).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_c.emit(
                        "game-log",
                        serde_json::json!({ "profileId": &pid, "level": "info", "line": line }),
                    );
                }
            });
        }

        if let Some(err) = stderr {
            let app_c = app.clone();
            let pid = profile_id.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::with_capacity(4096, err).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_c.emit(
                        "game-log",
                        serde_json::json!({ "profileId": &pid, "level": "warn", "line": line }),
                    );
                }
            });
        }

        let map_ref = self.active.clone();
        let app_exit = app.clone();
        let pid_exit = profile_id.clone();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(std::time::Duration::from_millis(800)).await;
                let mut guard = map_ref.lock().await;
                match guard.get_mut(&pid_exit) {
                    Some(child) => match child.try_wait() {
                        Ok(Some(status)) => {
                            guard.remove(&pid_exit);
                            drop(guard);
                            discord.clear().await;
                            let _ = app_exit.emit(
                                "game-state",
                                serde_json::json!({
                                    "profileId": &pid_exit,
                                    "state": "stopped",
                                    "exitCode": status.code()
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
        let mut guard = self.active.lock().await;
        if let Some(mut child) = guard.remove(profile_id) {
            let _ = child.kill().await;
            return Ok(true);
        }
        Ok(false)
    }
}

pub fn build_gc_flags(min_ram_mb: u32, max_ram_mb: u32, preset: &str) -> Vec<String> {
    let mut flags = vec![
        format!("-Xms{}M", min_ram_mb.min(max_ram_mb)),
        format!("-Xmx{}M", max_ram_mb),
        "-Dlog4j2.formatMsgNoLookups=true".to_string(),
        "-Dsun.stdout.encoding=UTF-8".to_string(),
    ];

    match preset {
        "lowmem" => flags.extend([
            "-XX:+UseG1GC".into(),
            "-XX:G1HeapRegionSize=4M".into(),
            "-XX:+UseStringDeduplication".into(),
            "-XX:SoftRefLRUPolicyMSPerMB=0".into(),
            "-XX:MinHeapFreeRatio=5".into(),
            "-XX:MaxHeapFreeRatio=15".into(),
            "-XX:MaxGCPauseMillis=100".into(),
            "-XX:+DisableExplicitGC".into(),
        ]),
        "zgc" => flags.extend([
            "-XX:+UseZGC".into(),
            "-XX:+ZGenerational".into(),
            "-XX:+UnlockExperimentalVMOptions".into(),
        ]),
        "aikar" => flags.extend([
            "-XX:+UseG1GC".into(),
            "-XX:+ParallelRefProcEnabled".into(),
            "-XX:MaxGCPauseMillis=200".into(),
            "-XX:+UnlockExperimentalVMOptions".into(),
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
