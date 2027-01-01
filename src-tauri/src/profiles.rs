use crate::error::{LauncherError, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileAsset {
    pub name: String,
    pub display_name: String,
    pub kind: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub modified_ts: u64,
    pub enabled: bool,
    pub tracked_project_id: Option<String>,
    pub version_number: Option<String>,
    pub icon_url: Option<String>,
}

fn default_accent() -> String {
    "#10B981".to_string()
}

pub fn asset_subdir(kind: &str) -> Result<&'static str> {
    match kind {
        "mod" | "mods" => Ok("mods"),
        "resourcepack" | "resourcepacks" => Ok("resourcepacks"),
        "shaderpack" | "shaderpacks" => Ok("shaderpacks"),
        "datapack" | "datapacks" => Ok("datapacks"),
        "world" | "worlds" | "saves" => Ok("saves"),
        _ => Err(LauncherError::UnsupportedVersion(format!(
            "Bilinmeyen içerik türü: {kind}"
        ))),
    }
}

fn resolve_lock_path(game_dir: &Path) -> PathBuf {
    let primary = game_dir.join("barium.lock.json");
    if primary.exists() {
        primary
    } else {
        game_dir.join("kuzgun.lock.json")
    }
}

fn safe_filename(name: &str) -> Result<String> {
    let trimmed = name.trim();
    let has_reserved = trimmed
        .chars()
        .any(|c| matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'));
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || has_reserved
        || trimmed.contains("..")
    {
        return Err(LauncherError::Process("Geçersiz dosya veya klasör adı.".into()));
    }
    Ok(trimmed.to_string())
}

fn dir_size_bytes(path: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = std::fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() {
                    total = total.saturating_add(meta.len());
                } else if meta.is_dir() {
                    total = total.saturating_add(dir_size_bytes(&p));
                }
            }
        }
    }
    total
}

fn count_mods_in_dir(game_dir: &Path) -> u32 {
    let mods_dir = game_dir.join("mods");
    let mut count = 0u32;
    if let Ok(entries) = std::fs::read_dir(mods_dir) {
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().to_lowercase();
            if fname.ends_with(".jar") || fname.ends_with(".jar.disabled") {
                count = count.saturating_add(1);
            }
        }
    }
    count
}

pub async fn load_profiles(path: &Path) -> Result<Vec<LauncherProfile>> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = tokio::fs::read(path).await?;
    let mut profiles: Vec<LauncherProfile> = serde_json::from_slice(&raw)?;
    for p in &mut profiles {
        let dir = PathBuf::from(&p.game_dir);
        let disk_mods = count_mods_in_dir(&dir);
        let primary_lock = dir.join("barium.lock.json");
        let lock_path = if primary_lock.exists() {
            primary_lock
        } else {
            dir.join("kuzgun.lock.json")
        };
        let mut lock_count = 0u32;
        if let Ok(lock_raw) = tokio::fs::read(&lock_path).await {
            if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&lock_raw) {
                if let Some(entries) = val.get("entries").and_then(|e| e.as_object()) {
                    lock_count = entries.len() as u32;
                }
            }
        }
        p.mod_count = disk_mods.max(lock_count);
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

/// Profil içindeki mod, kaynak paketi, shader, datapack veya dünyaları (saves) doğrudan diskten listeler.
pub async fn list_profile_assets(game_dir: &Path, kind: &str) -> Result<Vec<ProfileAsset>> {
    let subdir = asset_subdir(kind)?;
    let target = game_dir.join(subdir);
    tokio::fs::create_dir_all(&target).await?;

    // Kilit dosyasından başlık / ikon / sürüm eşleşmesi oluştur
    let lock_path = {
        let p = game_dir.join("barium.lock.json");
        if p.exists() { p } else { game_dir.join("kuzgun.lock.json") }
    };
    let mut lock_by_file: HashMap<String, (String, String, String, Option<String>)> = HashMap::new();
    if let Ok(raw) = tokio::fs::read(&lock_path).await {
        if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&raw) {
            if let Some(entries) = val.get("entries").and_then(|e| e.as_object()) {
                for (pid, entry) in entries {
                    if let Some(fname) = entry.get("filename").and_then(|v| v.as_str()) {
                        let title = entry.get("title").and_then(|v| v.as_str()).unwrap_or(fname).to_string();
                        let ver = entry.get("versionNumber").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let icon = entry.get("iconUrl").and_then(|v| v.as_str()).map(|s| s.to_string());
                        lock_by_file.insert(fname.to_string(), (pid.clone(), title, ver, icon));
                    }
                }
            }
        }
    }

    let kind_owned = kind.to_string();
    let is_world = subdir == "saves";
    let items = tokio::task::spawn_blocking(move || {
        let mut out = Vec::new();
        let Ok(entries) = std::fs::read_dir(&target) else {
            return out;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(meta) = entry.metadata() else { continue };
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name.ends_with(".tmp") || name.ends_with(".part") {
                continue;
            }
            if is_world && !meta.is_dir() {
                continue;
            }
            if !is_world && meta.is_dir() {
                continue;
            }

            let disabled = name.ends_with(".disabled");
            let base_name = if disabled {
                name.trim_end_matches(".disabled").to_string()
            } else {
                name.clone()
            };

            let (tracked_project_id, display_name, version_number, icon_url) =
                if let Some((pid, title, ver, icon)) = lock_by_file.get(&base_name) {
                    (Some(pid.clone()), title.clone(), Some(ver.clone()), icon.clone())
                } else {
                    (None, base_name.clone(), None, None)
                };

            let size_bytes = if meta.is_dir() {
                dir_size_bytes(&path)
            } else {
                meta.len()
            };

            let modified_ts = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);

            out.push(ProfileAsset {
                name: base_name,
                display_name,
                kind: kind_owned.clone(),
                is_dir: meta.is_dir(),
                size_bytes,
                modified_ts,
                enabled: !disabled,
                tracked_project_id,
                version_number,
                icon_url,
            });
        }
        out.sort_by(|a, b| a.display_name.to_lowercase().cmp(&b.display_name.to_lowercase()));
        out
    })
    .await
    .map_err(|e| LauncherError::Process(format!("Klasör okuma hatası: {e}")))?;

    Ok(items)
}

pub async fn toggle_profile_file(
    game_dir: &Path,
    kind: &str,
    filename: &str,
    enabled: bool,
) -> Result<()> {
    let subdir = asset_subdir(kind)?;
    if subdir == "saves" {
        return Ok(());
    }
    let safe = safe_filename(filename)?;
    let folder = game_dir.join(subdir);
    let active_path = folder.join(&safe);
    let disabled_path = folder.join(format!("{safe}.disabled"));

    if enabled && disabled_path.exists() {
        tokio::fs::rename(&disabled_path, &active_path).await?;
    } else if !enabled && active_path.exists() {
        tokio::fs::rename(&active_path, &disabled_path).await?;
    }

    // Kilit dosyası varsa senkron tut
    let lock_path = resolve_lock_path(game_dir);
    if lock_path.exists() {
        if let Ok(raw) = tokio::fs::read(&lock_path).await {
            if let Ok(mut val) = serde_json::from_slice::<serde_json::Value>(&raw) {
                let mut changed = false;
                if let Some(entries) = val.get_mut("entries").and_then(|e| e.as_object_mut()) {
                    for entry in entries.values_mut() {
                        if entry.get("filename").and_then(|v| v.as_str()) == Some(safe.as_str()) {
                            entry["enabled"] = serde_json::Value::Bool(enabled);
                            changed = true;
                        }
                    }
                }
                if changed {
                    if let Ok(bytes) = serde_json::to_vec_pretty(&val) {
                        let tmp = lock_path.with_extension("json.tmp");
                        if tokio::fs::write(&tmp, bytes).await.is_ok() {
                            let _ = tokio::fs::rename(&tmp, &lock_path).await;
                        }
                    }
                }
            }
        }
    }
    Ok(())
}

pub async fn delete_profile_asset(game_dir: &Path, kind: &str, name: &str) -> Result<()> {
    let subdir = asset_subdir(kind)?;
    let safe = safe_filename(name)?;
    let folder = game_dir.join(subdir);
    let target = folder.join(&safe);
    let disabled_target = folder.join(format!("{safe}.disabled"));

    if subdir == "saves" {
        if target.is_dir() {
            tokio::fs::remove_dir_all(&target).await?;
        }
        return Ok(());
    }

    if target.exists() {
        let _ = tokio::fs::remove_file(&target).await;
    }
    if disabled_target.exists() {
        let _ = tokio::fs::remove_file(&disabled_target).await;
    }

    // Kilit dosyasından da temizle
    let lock_path = resolve_lock_path(game_dir);
    if lock_path.exists() {
        if let Ok(raw) = tokio::fs::read(&lock_path).await {
            if let Ok(mut val) = serde_json::from_slice::<serde_json::Value>(&raw) {
                if let Some(entries) = val.get_mut("entries").and_then(|e| e.as_object_mut()) {
                    entries.retain(|_, v| v.get("filename").and_then(|f| f.as_str()) != Some(safe.as_str()));
                }
                if let Ok(bytes) = serde_json::to_vec_pretty(&val) {
                    let tmp = lock_path.with_extension("json.tmp");
                    if tokio::fs::write(&tmp, bytes).await.is_ok() {
                        let _ = tokio::fs::rename(&tmp, &lock_path).await;
                    }
                }
            }
        }
    }
    Ok(())
}

pub async fn import_profile_file(
    game_dir: &Path,
    kind: &str,
    filename: &str,
    data_bytes: Vec<u8>,
) -> Result<()> {
    let subdir = asset_subdir(kind)?;
    if subdir == "saves" {
        return Err(LauncherError::Process(
            "Dünya klasörlerini 'Klasörü Aç' üzerinden saves içine kopyalayabilirsin.".into(),
        ));
    }
    let safe = safe_filename(filename)?;
    let folder = game_dir.join(subdir);
    tokio::fs::create_dir_all(&folder).await?;
    let dest = folder.join(&safe);
    tokio::fs::write(&dest, data_bytes).await?;
    Ok(())
}
