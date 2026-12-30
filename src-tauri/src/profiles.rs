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
}

pub async fn load_profiles(path: &Path) -> Result<Vec<LauncherProfile>> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = tokio::fs::read(path).await?;
    Ok(serde_json::from_slice(&raw)?)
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
