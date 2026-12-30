use crate::content::models::ProfileContentLock;
use crate::content::modrinth::ModrinthClient;
use crate::error::Result;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;

/// Hile veya yetkisiz ağ manipülasyonu içermeyen istemci yapılandırması.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientProfile {
    pub schema_version: u8,
    pub entity_shadows: bool,
    pub smooth_lighting: bool,
    pub bob_view: bool,
    pub fov_effect_scale: f32,
    pub screen_effect_scale: f32,
    pub simulation_distance: u8,
    pub biome_blend_radius: u8,
    pub max_fps: u32,
    pub smooth_camera: bool,
    pub smooth_zoom: bool,
    pub minimal_hud: bool,
}

impl Default for ClientProfile {
    fn default() -> Self {
        Self {
            schema_version: 1,
            entity_shadows: false,
            smooth_lighting: true,
            bob_view: true,
            fov_effect_scale: 0.4,
            screen_effect_scale: 0.5,
            simulation_distance: 8,
            biome_blend_radius: 2,
            max_fps: 260,
            smooth_camera: true,
            smooth_zoom: true,
            minimal_hud: true,
        }
    }
}

impl ClientProfile {
    pub async fn load(path: &Path) -> Result<Self> {
        if !path.exists() {
            return Ok(Self::default());
        }
        let raw = tokio::fs::read(path).await?;
        Ok(serde_json::from_slice(&raw)?)
    }

    pub async fn write_atomic(&self, path: &Path) -> Result<()> {
        if let Some(parent) = path.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        let temp = path.with_extension("json.tmp");
        let payload = serde_json::to_vec_pretty(self)?;
        tokio::fs::write(&temp, payload).await?;
        tokio::fs::rename(&temp, path).await?;
        Ok(())
    }

    /// Mevcut tuş atamalarını bozmadan Minecraft options.txt dosyasına performans ve hareket ayarlarını yazar.
    pub async fn apply_to_options_txt(&self, game_dir: &Path) -> Result<()> {
        tokio::fs::create_dir_all(game_dir).await?;
        let options_path = game_dir.join("options.txt");
        let mut map: BTreeMap<String, String> = BTreeMap::new();

        if options_path.exists() {
            let content = tokio::fs::read_to_string(&options_path).await?;
            for line in content.lines() {
                if let Some((k, v)) = line.split_once(':') {
                    map.insert(k.trim().to_string(), v.trim().to_string());
                }
            }
        }

        map.insert("enableVsync".into(), "false".into());
        map.insert("entityShadows".into(), self.entity_shadows.to_string());
        map.insert("ao".into(), self.smooth_lighting.to_string());
        map.insert("bobView".into(), self.bob_view.to_string());
        map.insert("fovEffectScale".into(), format!("{:.2}", self.fov_effect_scale));
        map.insert("screenEffectScale".into(), format!("{:.2}", self.screen_effect_scale));
        map.insert("simulationDistance".into(), self.simulation_distance.to_string());
        map.insert("biomeBlendRadius".into(), self.biome_blend_radius.to_string());
        map.insert("maxFps".into(), self.max_fps.to_string());
        map.insert("pauseOnLostFocus".into(), "false".into());

        let out = map
            .into_iter()
            .map(|(k, v)| format!("{k}:{v}"))
            .collect::<Vec<_>>()
            .join("\n");
        let temp = options_path.with_extension("txt.tmp");
        tokio::fs::write(&temp, format!("{out}\n")).await?;
        tokio::fs::rename(&temp, options_path).await?;
        Ok(())
    }
}

/// Açık kaynak performans mod paketini (Sodium, Lithium, FerriteCore, ImmediatelyFast, Iris)
/// doğrudan Modrinth v2 API üzerinden profile kurar.
pub async fn install_performance_bundle(
    modrinth: &ModrinthClient,
    game_dir: &Path,
    mc_version: &str,
    loader: &str,
) -> Result<(ProfileContentLock, Vec<String>)> {
    let slugs = ["sodium", "lithium", "ferrite-core", "immediatelyfast", "iris"];
    let mut skipped = Vec::new();
    let mut last_lock = ProfileContentLock::load(&game_dir.join("kuzgun.lock.json")).await?;

    for slug in slugs {
        match modrinth.install_project(slug, game_dir, mc_version, loader).await {
            Ok(updated) => last_lock = updated,
            Err(_) => skipped.push(slug.to_string()),
        }
    }

    Ok((last_lock, skipped))
}
