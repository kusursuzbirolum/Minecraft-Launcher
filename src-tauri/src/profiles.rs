use crate::error::Result;
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherProfile {
    pub id: String,
    pub name: String,
    pub mc_version: String,
    pub loader: String,
    pub loader_version: String,
    pub game_dir: String,
    pub last_played: String,
    pub description: String,
    #[serde(default = "default_accent")]
    pub icon_color: String,
    #[serde(default)]
    pub custom_ram_mb: Option<u32>,
    #[serde(default)]
    pub custom_min_ram_mb: Option<u32>,
    #[serde(default)]
    pub custom_width: Option<u32>,
    #[serde(default)]
    pub custom_height: Option<u32>,
    #[serde(default)]
    pub custom_extra_args: Option<String>,
    #[serde(default)]
    pub mod_count: u32,
}

fn default_accent() -> String {
    "#16A34A".to_string()
}

pub async fn load_profiles(path: &Path) -> Result<Vec<LauncherProfile>> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = tokio::fs::read(path).await?;
    let mut profiles: Vec<LauncherProfile> = serde_json::from_slice(&raw)?;
    for p in &mut profiles {
        let primary_lock = Path::new(&p.game_dir).join("barium.lock.json");
        let lock_path = if primary_lock.exists() {
            primary_lock
        } else {
            Path::new(&p.game_dir).join("kuzgun.lock.json")
        };
        if let Ok(lock_raw) = tokio::fs::read(&lock_path).await {
            if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&lock_raw) {
                if let Some(entries) = val.get("entries").and_then(|e| e.as_object()) {
                    p.mod_count = entries.len() as u32;
                }
            }
        }
    }
    Ok(profiles)
}

pub async fn save_profiles(path: &Path, profiles: &[LauncherProfile]) -> Result<()> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let temp = path.with_extension("json.tmp");
    let data = serde_json::to_vec_pretty(profiles)?;
    tokio::fs::write(&temp, data).await?;
    tokio::fs::rename(&temp, path).await?;
    Ok(())
}
