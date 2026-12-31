use std::io::{Read, Write};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

/// Sıfır dış bağımlılıklı, ultra düşük RAM tüketimli Discord Rich Presence IPC istemcisi.
/// Not: Discord IPC el sıkışması gerçek bir Discord Developer Portal Application ID gerektirir.
/// Başka bir uygulamaya ait ("Music" vb.) sahte ID kullanılmaz; ID boşsa bağlantı sessizce atlanır.
#[derive(Clone)]
pub struct DiscordRpc {
    state: Arc<Mutex<RpcState>>,
}

struct RpcState {
    enabled: bool,
    app_id: String,
    active_details: Option<(String, String, u64)>,
    #[cfg(windows)]
    pipe: Option<std::fs::File>,
    #[cfg(unix)]
    pipe: Option<std::os::unix::net::UnixStream>,
}

impl Default for DiscordRpc {
    fn default() -> Self {
        Self {
            state: Arc::new(Mutex::new(RpcState {
                enabled: true,
                app_id: String::new(),
                active_details: None,
                pipe: None,
            })),
        }
    }
}

fn encode_frame(opcode: u32, payload: &str) -> Vec<u8> {
    let bytes = payload.as_bytes();
    let mut out = Vec::with_capacity(8 + bytes.len());
    out.extend_from_slice(&opcode.to_le_bytes());
    out.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
    out.extend_from_slice(bytes);
    out
}

fn now_epoch() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[cfg(windows)]
fn open_ipc_pipe() -> Option<std::fs::File> {
    use std::fs::OpenOptions;
    for i in 0..10 {
        let path = format!(r"\\.\pipe\discord-ipc-{i}");
        if let Ok(file) = OpenOptions::new().read(true).write(true).open(&path) {
            return Some(file);
        }
    }
    None
}

#[cfg(unix)]
fn open_ipc_pipe() -> Option<std::os::unix::net::UnixStream> {
    use std::os::unix::net::UnixStream;
    let base = std::env::var("XDG_RUNTIME_DIR")
        .or_else(|_| std::env::var("TMPDIR"))
        .unwrap_or_else(|_| "/tmp".to_string());
    for i in 0..10 {
        let path = format!("{}/discord-ipc-{i}", base.trim_end_matches('/'));
        if let Ok(stream) = UnixStream::connect(&path) {
            let _ = stream.set_read_timeout(Some(std::time::Duration::from_millis(800)));
            let _ = stream.set_write_timeout(Some(std::time::Duration::from_millis(800)));
            return Some(stream);
        }
    }
    None
}

fn send_frame(
    #[cfg(windows)] pipe: &mut std::fs::File,
    #[cfg(unix)] pipe: &mut std::os::unix::net::UnixStream,
    opcode: u32,
    json: &str,
    read_ack: bool,
) -> std::io::Result<()> {
    let frame = encode_frame(opcode, json);
    pipe.write_all(&frame)?;
    pipe.flush()?;
    if read_ack {
        let mut header = [0u8; 8];
        if pipe.read_exact(&mut header).is_ok() {
            let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
            if len > 0 && len <= 16_384 {
                let mut discard = vec![0u8; len];
                let _ = pipe.read_exact(&mut discard);
            }
        }
    }
    Ok(())
}

fn is_valid_app_id(id: &str) -> bool {
    id.len() >= 15 && id.chars().all(|c| c.is_ascii_digit())
}

impl DiscordRpc {
    pub async fn configure(&self, enabled: bool, app_id: Option<String>) {
        let state = self.state.clone();
        let _ = tokio::task::spawn_blocking(move || {
            let Ok(mut st) = state.lock() else {
                return;
            };
            st.enabled = enabled;
            let cleaned = app_id.unwrap_or_default().trim().to_string();
            if st.app_id != cleaned {
                st.app_id = cleaned;
                Self::clear_locked(&mut st);
            }
            if !enabled || !is_valid_app_id(&st.app_id) {
                Self::clear_locked(&mut st);
            } else if let Some((details, state_text, start_ts)) = st.active_details.clone() {
                Self::push_activity_locked(&mut st, &details, &state_text, start_ts);
            }
        })
        .await;
    }

    pub async fn set_playing(&self, profile_name: &str, mc_version: &str, loader: &str) {
        let details = format!("{} · Barium Launcher", profile_name);
        let loader_label = match loader {
            "fabric" => "Fabric",
            "quilt" => "Quilt",
            "neoforge" => "NeoForge",
            "forge" => "Forge",
            _ => "Vanilla",
        };
        let state_text = format!("Minecraft {mc_version} · {loader_label}");
        let start_ts = now_epoch();
        let state = self.state.clone();

        let _ = tokio::task::spawn_blocking(move || {
            let Ok(mut st) = state.lock() else {
                return;
            };
            st.active_details = Some((details.clone(), state_text.clone(), start_ts));
            if st.enabled && is_valid_app_id(&st.app_id) {
                Self::push_activity_locked(&mut st, &details, &state_text, start_ts);
            }
        })
        .await;
    }

    pub async fn clear(&self) {
        let state = self.state.clone();
        let _ = tokio::task::spawn_blocking(move || {
            let Ok(mut st) = state.lock() else {
                return;
            };
            st.active_details = None;
            Self::clear_locked(&mut st);
        })
        .await;
    }

    fn ensure_connected_locked(st: &mut RpcState) -> bool {
        if !is_valid_app_id(&st.app_id) {
            return false;
        }
        if st.pipe.is_some() {
            return true;
        }
        let Some(mut pipe) = open_ipc_pipe() else {
            return false;
        };
        let handshake = serde_json::json!({
            "v": 1,
            "client_id": st.app_id,
        })
        .to_string();
        if send_frame(&mut pipe, 0, &handshake, true).is_ok() {
            st.pipe = Some(pipe);
            true
        } else {
            false
        }
    }

    fn push_activity_locked(st: &mut RpcState, details: &str, state_text: &str, start_ts: u64) {
        if !Self::ensure_connected_locked(st) {
            return;
        }
        let pid = std::process::id();
        let nonce = format!("barium-{}", now_epoch());
        let payload = serde_json::json!({
            "cmd": "SET_ACTIVITY",
            "args": {
                "pid": pid,
                "activity": {
                    "details": details,
                    "state": state_text,
                    "timestamps": { "start": start_ts },
                    "assets": {
                        "large_image": "barium_logo",
                        "large_text": "Barium Launcher"
                    }
                }
            },
            "nonce": nonce
        })
        .to_string();

        let send_err = match st.pipe.as_mut() {
            Some(pipe) => send_frame(pipe, 1, &payload, false).is_err(),
            None => true,
        };
        if send_err {
            st.pipe = None;
        }
    }

    fn clear_locked(st: &mut RpcState) {
        if let Some(pipe) = st.pipe.as_mut() {
            let pid = std::process::id();
            let payload = serde_json::json!({
                "cmd": "SET_ACTIVITY",
                "args": { "pid": pid, "activity": null },
                "nonce": format!("barium-clr-{}", now_epoch())
            })
            .to_string();
            let _ = send_frame(pipe, 1, &payload, false);
        }
        st.pipe = None;
    }
}
