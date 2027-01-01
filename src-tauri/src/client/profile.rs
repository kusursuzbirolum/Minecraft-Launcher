use crate::content::models::ProfileContentLock;
use crate::content::modrinth::ModrinthClient;
use crate::error::Result;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;

/// Saf Rust Barium Client yapılandırması (`barium-client.json`).
/// Oyun içi grafik/video ayarlarını ezmez; yalnızca kullanıcının açıkça seçtiği
/// görüş mesafesini (2–128 chunk) ve isteğe bağlı gama değerini yazar.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientProfile {
    #[serde(default = "default_schema")]
    pub schema_version: u8,
    // İsteğe bağlı oyun içi options.txt değerleri (varsayılan olarak başlatmada dokunulmaz)
    #[serde(default)]
    pub entity_shadows: bool,
    #[serde(default)]
    pub smooth_lighting: bool,
    #[serde(default)]
    pub bob_view: bool,
    #[serde(default)]
    pub fov_effect_scale: f32,
    #[serde(default)]
    pub screen_effect_scale: f32,
    #[serde(default = "default_render_dist")]
    pub render_distance: u8,
    #[serde(default = "default_sim_dist")]
    pub simulation_distance: u8,
    #[serde(default)]
    pub biome_blend_radius: u8,
    #[serde(default = "default_max_fps")]
    pub max_fps: u32,
    #[serde(default)]
    pub low_memory_mode: bool,
    #[serde(default)]
    pub auto_apply_on_launch: bool,
    #[serde(default)]
    pub auto_trim_ram: bool,
    #[serde(default = "default_true")]
    pub strict_500_mode: bool,
    #[serde(default = "default_ram_target")]
    pub ram_target_mb: u32,
    #[serde(default)]
    pub hard_ws_cap: bool,
    #[serde(default)]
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

fn default_schema() -> u8 { 7 }
fn default_true() -> bool { true }
fn default_render_dist() -> u8 { 8 }
fn default_sim_dist() -> u8 { 8 }
fn default_max_fps() -> u32 { 120 }
fn default_ram_target() -> u32 { 500 }
fn default_zoom_fov() -> u8 { 25 }
fn default_hud_scale() -> f32 { 1.0 }
fn default_hud_opacity() -> u8 { 72 }
fn default_accent_color() -> String { "#10B981".to_string() }
fn default_corner() -> String { "top-left".to_string() }

impl Default for ClientProfile {
    fn default() -> Self {
        Self {
            schema_version: 7,
            entity_shadows: true,
            smooth_lighting: true,
            bob_view: true,
            fov_effect_scale: 1.0,
            screen_effect_scale: 1.0,
            render_distance: 8,
            simulation_distance: 8,
            biome_blend_radius: 2,
            max_fps: 120,
            low_memory_mode: false,
            auto_apply_on_launch: false,
            auto_trim_ram: false,
            strict_500_mode: true,
            ram_target_mb: 500,
            hard_ws_cap: false,
            low_jit_mem: false,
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
        let mut cfg: Self = serde_json::from_slice(&raw)?;
        // Eski sürümlerden kalan FPS düşürücü ayarları (C1-only JIT, sürekli EmptyWorkingSet, sert WS sınırı) kapat.
        if cfg.schema_version < 7 {
            cfg.low_jit_mem = false;
            cfg.auto_trim_ram = false;
            cfg.hard_ws_cap = false;
            cfg.schema_version = 7;
        }
        Ok(cfg)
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

    /// Oyun içi grafik/yazı/parçacık ayarlarını bozmadan yalnızca kullanıcının
    /// açıkça belirlediği renderDistance (2–128), simulationDistance (5–32) ve isteğe bağlı gamma değerini yazar.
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

        map.insert("renderDistance".into(), self.render_distance.clamp(2, 128).to_string());
        map.insert("simulationDistance".into(), self.simulation_distance.clamp(5, 32).to_string());
        if self.full_bright {
            map.insert("gamma".into(), "10.0".into());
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
