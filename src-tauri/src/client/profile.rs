use crate::content::models::ProfileContentLock;
use crate::content::modrinth::ModrinthClient;
use crate::error::Result;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;

/// Saf Rust Barium Client yapılandırması (`barium-client.json` + `options.txt`).
/// Ek Java moduna ihtiyaç duymadan her Minecraft sürümünde (Vanilla, Fabric, Quilt, NeoForge, 26.x) çalışır.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientProfile {
    #[serde(default = "default_schema")]
    pub schema_version: u8,
    // Oyun performansı & options.txt
    #[serde(default)]
    pub entity_shadows: bool,
    #[serde(default)]
    pub smooth_lighting: bool,
    #[serde(default)]
    pub bob_view: bool,
    #[serde(default = "default_zero")]
    pub fov_effect_scale: f32,
    #[serde(default = "default_zero")]
    pub screen_effect_scale: f32,
    #[serde(default = "default_render_dist")]
    pub render_distance: u8,
    #[serde(default = "default_sim_dist")]
    pub simulation_distance: u8,
    #[serde(default)]
    pub biome_blend_radius: u8,
    #[serde(default = "default_max_fps")]
    pub max_fps: u32,
    #[serde(default = "default_true")]
    pub low_memory_mode: bool,
    #[serde(default = "default_true")]
    pub auto_apply_on_launch: bool,
    #[serde(default = "default_true")]
    pub auto_trim_ram: bool,
    #[serde(default = "default_true")]
    pub strict_500_mode: bool,
    #[serde(default = "default_ram_target")]
    pub ram_target_mb: u32,
    #[serde(default)]
    pub hard_ws_cap: bool,
    #[serde(default = "default_true")]
    pub low_jit_mem: bool,
    #[serde(default)]
    pub full_bright: bool,
    // Geriye dönük uyumluluk alanları
    #[serde(default = "default_true")]
    pub hud_enabled: bool,
    #[serde(default = "default_true")]
    pub fps_hud: bool,
    #[serde(default = "default_true")]
    pub coords_hud: bool,
    #[serde(default = "default_true")]
    pub memory_hud: bool,
    #[serde(default)]
    pub keystrokes_hud: bool,
    #[serde(default)]
    pub cps_hud: bool,
    #[serde(default)]
    pub armor_hud: bool,
    #[serde(default)]
    pub biome_hud: bool,
    #[serde(default)]
    pub direction_hud: bool,
    #[serde(default = "default_true")]
    pub smooth_camera: bool,
    #[serde(default = "default_true")]
    pub smooth_zoom: bool,
    #[serde(default = "default_zoom_fov")]
    pub zoom_fov: u8,
    #[serde(default = "default_true")]
    pub zoom_scrollable: bool,
    #[serde(default = "default_true")]
    pub minimal_hud: bool,
    #[serde(default = "default_hud_scale")]
    pub hud_scale: f32,
    #[serde(default = "default_hud_opacity")]
    pub hud_opacity: u8,
    #[serde(default = "default_accent_color")]
    pub accent_color: String,
    #[serde(default = "default_corner")]
    pub hud_corner: String,
}

fn default_schema() -> u8 { 5 }
fn default_true() -> bool { true }
fn default_zero() -> f32 { 0.0 }
fn default_render_dist() -> u8 { 4 }
fn default_sim_dist() -> u8 { 5 }
fn default_max_fps() -> u32 { 90 }
fn default_ram_target() -> u32 { 500 }
fn default_zoom_fov() -> u8 { 25 }
fn default_hud_scale() -> f32 { 1.0 }
fn default_hud_opacity() -> u8 { 72 }
fn default_accent_color() -> String { "#10B981".to_string() }
fn default_corner() -> String { "top-left".to_string() }

impl Default for ClientProfile {
    fn default() -> Self {
        Self {
            schema_version: 5,
            entity_shadows: false,
            smooth_lighting: false,
            bob_view: false,
            fov_effect_scale: 0.0,
            screen_effect_scale: 0.0,
            render_distance: 4,
            simulation_distance: 5,
            biome_blend_radius: 0,
            max_fps: 90,
            low_memory_mode: true,
            auto_apply_on_launch: true,
            auto_trim_ram: true,
            strict_500_mode: true,
            ram_target_mb: 500,
            hard_ws_cap: false,
            low_jit_mem: true,
            full_bright: false,
            hud_enabled: true,
            fps_hud: true,
            coords_hud: true,
            memory_hud: true,
            keystrokes_hud: false,
            cps_hud: false,
            armor_hud: false,
            biome_hud: false,
            direction_hud: false,
            smooth_camera: true,
            smooth_zoom: true,
            zoom_fov: 25,
            zoom_scrollable: true,
            minimal_hud: true,
            hud_scale: 1.0,
            hud_opacity: 72,
            accent_color: "#10B981".to_string(),
            hud_corner: "top-left".to_string(),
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

    /// Java modu olmadan, doğrudan Rust ile Minecraft options.txt dosyasına maksimum RAM tasarrufu yazar.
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

        let effective_render = if self.strict_500_mode {
            self.render_distance.clamp(2, 5)
        } else {
            self.render_distance.clamp(2, 24)
        };
        let effective_sim = if self.strict_500_mode {
            5
        } else {
            self.simulation_distance.clamp(5, 16)
        };

        map.insert("enableVsync".into(), "false".into());
        map.insert("entityShadows".into(), self.entity_shadows.to_string());
        map.insert("ao".into(), self.smooth_lighting.to_string());
        map.insert("bobView".into(), self.bob_view.to_string());
        map.insert("fovEffectScale".into(), format!("{:.2}", self.fov_effect_scale));
        map.insert("screenEffectScale".into(), format!("{:.2}", self.screen_effect_scale));
        map.insert("renderDistance".into(), effective_render.to_string());
        map.insert("simulationDistance".into(), effective_sim.to_string());
        map.insert("biomeBlendRadius".into(), self.biome_blend_radius.min(7).to_string());
        map.insert("maxFps".into(), self.max_fps.to_string());
        map.insert("pauseOnLostFocus".into(), "false".into());
        map.insert("inactivityFpsLimit".into(), "\"afk\"".into());
        if self.full_bright {
            map.insert("gamma".into(), "15.0".into());
        }

        if self.low_memory_mode || self.strict_500_mode {
            map.insert("graphicsMode".into(), "0".into());
            map.insert("particles".into(), "2".into());
            map.insert("renderClouds".into(), "\"false\"".into());
            map.insert("mipmapLevels".into(), "0".into());
            map.insert("entityDistanceScaling".into(), "0.5".into());
            map.insert("prioritizeChunkUpdates".into(), "0".into());
            map.insert("onboardAccessibility".into(), "false".into());
            map.insert("menuBackgroundBlurriness".into(), "0".into());
            map.insert("chunkSectionFadeInTime".into(), "0.0".into());
            map.insert("weatherRadius".into(), "2".into());
        }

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

pub async fn install_performance_bundle(
    modrinth: &ModrinthClient,
    game_dir: &Path,
    mc_version: &str,
    loader: &str,
) -> Result<(ProfileContentLock, Vec<String>)> {
    let slugs = ["ferrite-core", "lithium", "sodium", "immediatelyfast", "entityculling"];
    let mut skipped = Vec::new();
    let lock_path = {
        let primary = game_dir.join("barium.lock.json");
        if primary.exists() {
            primary
        } else {
            game_dir.join("kuzgun.lock.json")
        }
    };
    let mut last_lock = ProfileContentLock::load(&lock_path).await?;

    for slug in slugs {
        match modrinth.install_project(slug, game_dir, mc_version, loader).await {
            Ok(updated) => last_lock = updated,
            Err(_) => skipped.push(slug.to_string()),
        }
    }

    Ok((last_lock, skipped))
}
