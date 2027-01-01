#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod auth;
mod client;
mod content;
mod core;
mod error;
mod profiles;

use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

use crate::auth::{elyby, microsoft, AccountMeta, AuthProvider};
use crate::client::profile::{install_performance_bundle, ClientProfile};
use crate::content::curseforge::CurseForgeProxyClient;
use crate::content::models::{ContentSearchHit, ProfileContentLock};
use crate::content::modrinth::ModrinthClient;
use crate::core::discord::DiscordRpc;
use crate::core::downloader::{
    download_batch_with_cancel, download_verified_file_fast, extract_natives_archive,
    DownloadTask, HashAlgo,
};
use crate::core::java::ensure_java_runtime;
use crate::core::jvm::{build_gc_flags, join_classpath, MemTuneConfig, ProcessManager, RuntimeSnapshot};
use crate::core::manifest::{
    current_native_classifier_key, maven_coord_to_path, rules_allow_current_os, AssetIndexFile,
    ManifestService, VersionSummary,
};
use crate::error::{LauncherError, Result};
use crate::profiles::{LauncherProfile, ProfileAsset};
use std::sync::atomic::Ordering;
use std::time::Duration;

pub struct AppState {
    pub http: reqwest::Client,
    pub data_dir: PathBuf,
    pub manifest: ManifestService,
    pub modrinth: ModrinthClient,
    pub curseforge: CurseForgeProxyClient,
    pub processes: ProcessManager,
    pub discord: DiscordRpc,
}

impl AppState {
    fn accounts_path(&self) -> PathBuf {
        self.data_dir.join("accounts.json")
    }
    fn profiles_path(&self) -> PathBuf {
        self.data_dir.join("profiles.json")
    }
    fn instance_dir(&self, profile_id: &str) -> PathBuf {
        self.data_dir.join("instances").join(profile_id)
    }
    fn runtimes_dir(&self) -> PathBuf {
        self.data_dir.join("runtimes")
    }
    fn shared_dir(&self) -> PathBuf {
        self.data_dir.join("shared")
    }
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct LaunchRequest {
    profile_id: String,
    account_id: String,
    min_ram_mb: u32,
    max_ram_mb: u32,
    gc_preset: String,
    width: u32,
    height: u32,
    fullscreen: bool,
    extra_args: String,
    use_authlib_injector: bool,
    discord_rpc_enabled: Option<bool>,
    discord_app_id: Option<String>,
    verify_files: Option<bool>,
    auto_trim_ram: Option<bool>,
    strict_500_mode: Option<bool>,
    ram_target_mb: Option<u32>,
    hard_ws_cap: Option<bool>,
    low_jit_mem: Option<bool>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProfilePayload {
    name: String,
    mc_version: String,
    loader: String,
    loader_version: String,
    description: String,
    #[serde(default = "default_accent_color")]
    icon_color: String,
    #[serde(default)]
    custom_ram_mb: Option<u32>,
    #[serde(default)]
    custom_min_ram_mb: Option<u32>,
    #[serde(default)]
    custom_width: Option<u32>,
    #[serde(default)]
    custom_height: Option<u32>,
    #[serde(default)]
    custom_extra_args: Option<String>,
}

fn default_accent_color() -> String {
    "#10B981".to_string()
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BundleInstallResult {
    lock: ProfileContentLock,
    skipped: Vec<String>,
}

fn open_dir_in_os(path: &Path) -> Result<()> {
    std::fs::create_dir_all(path)?;
    #[cfg(target_os = "windows")]
    let status = std::process::Command::new("explorer").arg(path).spawn();
    #[cfg(target_os = "macos")]
    let status = std::process::Command::new("open").arg(path).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let status = std::process::Command::new("xdg-open").arg(path).spawn();

    status.map_err(|e| LauncherError::Process(format!("Klasör açılamadı: {e}")))?;
    Ok(())
}

#[tauri::command]
async fn fetch_versions(
    state: State<'_, Arc<AppState>>,
    include_snapshots: bool,
) -> Result<Vec<VersionSummary>> {
    let manifest = state.manifest.fetch_remote_manifest().await?;
    Ok(manifest.filter_versions(include_snapshots))
}

#[tauri::command]
async fn fetch_loader_versions(
    state: State<'_, Arc<AppState>>,
    mc_version: String,
    loader: String,
) -> Result<Vec<String>> {
    state
        .manifest
        .fetch_loader_versions(&mc_version, &loader)
        .await
}

#[tauri::command]
async fn list_profiles(state: State<'_, Arc<AppState>>) -> Result<Vec<LauncherProfile>> {
    profiles::load_profiles(&state.profiles_path()).await
}

#[tauri::command]
async fn create_profile(
    state: State<'_, Arc<AppState>>,
    payload: ProfilePayload,
) -> Result<Vec<LauncherProfile>> {
    let trimmed_name = payload.name.trim().to_string();
    if trimmed_name.is_empty() {
        return Err(LauncherError::UnsupportedVersion("Profil adı boş olamaz.".into()));
    }
    let mut list = profiles::load_profiles(&state.profiles_path()).await?;
    let id = format!("prof-{}", Uuid::new_v4().simple());
    let game_dir = state.instance_dir(&id);
    tokio::fs::create_dir_all(&game_dir).await?;
    list.insert(
        0,
        LauncherProfile {
            id,
            name: trimmed_name,
            mc_version: payload.mc_version.trim().to_string(),
            loader: payload.loader,
            loader_version: payload.loader_version,
            game_dir: game_dir.to_string_lossy().to_string(),
            last_played: "Henüz açılmadı".into(),
            description: payload.description.trim().to_string(),
            icon_color: payload.icon_color,
            custom_ram_mb: payload.custom_ram_mb,
            custom_min_ram_mb: payload.custom_min_ram_mb,
            custom_width: payload.custom_width,
            custom_height: payload.custom_height,
            custom_extra_args: payload.custom_extra_args,
            mod_count: 0,
        },
    );
    profiles::save_profiles(&state.profiles_path(), &list).await?;
    profiles::load_profiles(&state.profiles_path()).await
}

#[tauri::command]
async fn update_profile(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    payload: ProfilePayload,
) -> Result<Vec<LauncherProfile>> {
    let trimmed_name = payload.name.trim().to_string();
    if trimmed_name.is_empty() {
        return Err(LauncherError::UnsupportedVersion("Profil adı boş olamaz.".into()));
    }
    let mut list = profiles::load_profiles(&state.profiles_path()).await?;
    let Some(target) = list.iter_mut().find(|p| p.id == profile_id) else {
        return Err(LauncherError::UnsupportedVersion("Düzenlenecek profil bulunamadı.".into()));
    };
    target.name = trimmed_name;
    target.mc_version = payload.mc_version.trim().to_string();
    target.loader = payload.loader;
    target.loader_version = payload.loader_version;
    target.description = payload.description.trim().to_string();
    target.icon_color = payload.icon_color;
    target.custom_ram_mb = payload.custom_ram_mb;
    target.custom_min_ram_mb = payload.custom_min_ram_mb;
    target.custom_width = payload.custom_width;
    target.custom_height = payload.custom_height;
    target.custom_extra_args = payload.custom_extra_args;
    profiles::save_profiles(&state.profiles_path(), &list).await?;
    profiles::load_profiles(&state.profiles_path()).await
}

#[tauri::command]
async fn duplicate_profile(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
) -> Result<Vec<LauncherProfile>> {
    let mut list = profiles::load_profiles(&state.profiles_path()).await?;
    let Some(orig) = list.iter().find(|p| p.id == profile_id).cloned() else {
        return Err(LauncherError::UnsupportedVersion("Kopyalanacak profil bulunamadı.".into()));
    };
    let new_id = format!("prof-{}", Uuid::new_v4().simple());
    let new_dir = state.instance_dir(&new_id);
    tokio::fs::create_dir_all(&new_dir).await?;
    list.insert(
        0,
        LauncherProfile {
            id: new_id,
            name: format!("{} (Kopya)", orig.name),
            game_dir: new_dir.to_string_lossy().to_string(),
            last_played: "Henüz açılmadı".into(),
            mod_count: 0,
            ..orig
        },
    );
    profiles::save_profiles(&state.profiles_path(), &list).await?;
    profiles::load_profiles(&state.profiles_path()).await
}

#[tauri::command]
async fn delete_profile(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
) -> Result<Vec<LauncherProfile>> {
    let mut list = profiles::load_profiles(&state.profiles_path()).await?;
    list.retain(|p| p.id != profile_id);
    profiles::save_profiles(&state.profiles_path(), &list).await?;
    profiles::load_profiles(&state.profiles_path()).await
}

#[tauri::command]
async fn open_profile_folder(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    subfolder: Option<String>,
) -> Result<()> {
    let base = state.instance_dir(&profile_id);
    let target = match subfolder.as_deref() {
        Some("mods") => base.join("mods"),
        Some("shaderpacks") => base.join("shaderpacks"),
        Some("resourcepacks") => base.join("resourcepacks"),
        Some("datapacks") => base.join("datapacks"),
        Some("saves") | Some("worlds") => base.join("saves"),
        Some("logs") => base.join("logs"),
        Some("screenshots") => base.join("screenshots"),
        _ => base,
    };
    open_dir_in_os(&target)
}

#[tauri::command]
async fn list_profile_assets(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    kind: String,
) -> Result<Vec<ProfileAsset>> {
    profiles::list_profile_assets(&state.instance_dir(&profile_id), &kind).await
}

#[tauri::command]
async fn toggle_profile_file(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    kind: String,
    filename: String,
    enabled: bool,
) -> Result<()> {
    profiles::toggle_profile_file(&state.instance_dir(&profile_id), &kind, &filename, enabled).await
}

#[tauri::command]
async fn delete_profile_asset(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    kind: String,
    name: String,
) -> Result<()> {
    profiles::delete_profile_asset(&state.instance_dir(&profile_id), &kind, &name).await
}

#[tauri::command]
async fn import_profile_file(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    kind: String,
    filename: String,
    bytes: Vec<u8>,
) -> Result<()> {
    if bytes.len() > 150 * 1024 * 1024 {
        return Err(LauncherError::Process("Dosya boyutu 150 MB sınırını aşıyor.".into()));
    }
    profiles::import_profile_file(&state.instance_dir(&profile_id), &kind, &filename, bytes).await
}

#[tauri::command]
async fn get_running_profiles(
    state: State<'_, Arc<AppState>>,
) -> Result<Vec<String>> {
    let mut running = state.processes.running_profiles().await;
    for prep in state.processes.preparing_profiles().await {
        if !running.contains(&prep) {
            running.push(prep);
        }
    }
    Ok(running)
}

#[tauri::command]
async fn get_launch_snapshot(state: State<'_, Arc<AppState>>) -> Result<RuntimeSnapshot> {
    Ok(state.processes.snapshot().await)
}

#[tauri::command]
async fn trim_game_ram(
    state: State<'_, Arc<AppState>>,
    profile_id: Option<String>,
) -> Result<Option<(u32, u32)>> {
    Ok(state.processes.trim_ram(profile_id.as_deref()).await)
}

#[tauri::command]
async fn open_data_folder(state: State<'_, Arc<AppState>>) -> Result<()> {
    open_dir_in_os(&state.data_dir)
}

#[tauri::command]
async fn list_accounts(state: State<'_, Arc<AppState>>) -> Result<Vec<AccountMeta>> {
    auth::load_accounts(&state.accounts_path()).await
}

#[tauri::command]
async fn add_offline_account(
    state: State<'_, Arc<AppState>>,
    username: String,
) -> Result<Vec<AccountMeta>> {
    let trimmed = username.trim();
    if trimmed.is_empty() {
        return Err(LauncherError::Auth("Kullanıcı adı boş olamaz.".into()));
    }
    let mut list = auth::load_accounts(&state.accounts_path()).await?;
    list.push(AccountMeta {
        id: Uuid::new_v4().to_string(),
        provider: AuthProvider::Offline,
        username: trimmed.to_string(),
        player_uuid: auth::offline_player_uuid(trimmed),
        domain: "Yerel (Çevrimdışı)".into(),
        last_used: chrono::Utc::now().format("%Y-%m-%d %H:%M").to_string(),
        expires_at: None,
        has_session: true,
    });
    auth::save_accounts(&state.accounts_path(), &list).await?;
    auth::load_accounts(&state.accounts_path()).await
}

#[tauri::command]
async fn login_elyby(
    state: State<'_, Arc<AppState>>,
    username: String,
    password: String,
) -> Result<Vec<AccountMeta>> {
    let account = elyby::authenticate(&state.http, &username, &password).await?;
    let mut list = auth::load_accounts(&state.accounts_path()).await?;
    list.retain(|a| !(a.provider == AuthProvider::ElyBy && a.player_uuid == account.player_uuid));
    list.push(account);
    auth::save_accounts(&state.accounts_path(), &list).await?;
    auth::load_accounts(&state.accounts_path()).await
}

#[tauri::command]
async fn start_microsoft_login(
    state: State<'_, Arc<AppState>>,
    azure_client_id: String,
) -> Result<microsoft::DeviceCodePrompt> {
    microsoft::start_device_code(&state.http, &azure_client_id).await
}

#[tauri::command]
async fn finish_microsoft_login(
    state: State<'_, Arc<AppState>>,
    azure_client_id: String,
    device_code: String,
    interval_secs: u64,
    expires_in_secs: u64,
) -> Result<Vec<AccountMeta>> {
    let account = microsoft::poll_device_code_and_login(
        &state.http,
        &azure_client_id,
        &device_code,
        interval_secs,
        expires_in_secs,
    )
    .await?;
    let mut list = auth::load_accounts(&state.accounts_path()).await?;
    list.retain(|a| !(a.provider == AuthProvider::Microsoft && a.player_uuid == account.player_uuid));
    list.push(account);
    auth::save_accounts(&state.accounts_path(), &list).await?;
    auth::load_accounts(&state.accounts_path()).await
}

#[tauri::command]
async fn remove_account(
    state: State<'_, Arc<AppState>>,
    account_id: String,
) -> Result<Vec<AccountMeta>> {
    let mut list = auth::load_accounts(&state.accounts_path()).await?;
    if let Some(acc) = list.iter().find(|a| a.id == account_id) {
        if acc.provider == AuthProvider::ElyBy {
            if let Ok(sec) = auth::load_secret(&account_id) {
                if let Some(ct) = sec.refresh_or_client_token {
                    let _ = elyby::invalidate(&state.http, &sec.access_token, &ct).await;
                }
            }
        }
    }
    let _ = auth::delete_secret(&account_id);
    list.retain(|a| a.id != account_id);
    auth::save_accounts(&state.accounts_path(), &list).await?;
    auth::load_accounts(&state.accounts_path()).await
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn search_content(
    state: State<'_, Arc<AppState>>,
    query: String,
    mc_version: String,
    loader: String,
    kind: String,
    source: String,
    category: Option<String>,
    sort: Option<String>,
    offset: Option<usize>,
) -> Result<Vec<ContentSearchHit>> {
    if source == "curseforge" {
        return state.curseforge.search(&query, &mc_version, &loader).await;
    }
    state
        .modrinth
        .search_filtered(
            &query,
            &mc_version,
            &loader,
            &kind,
            category.as_deref().unwrap_or("all"),
            sort.as_deref().unwrap_or("downloads"),
            offset.unwrap_or(0),
            24,
        )
        .await
}

#[tauri::command]
async fn get_profile_lock(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
) -> Result<ProfileContentLock> {
    let primary = state.instance_dir(&profile_id).join("barium.lock.json");
    let path = if primary.exists() {
        primary
    } else {
        state.instance_dir(&profile_id).join("kuzgun.lock.json")
    };
    ProfileContentLock::load(&path).await
}

#[tauri::command]
async fn install_content(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    project_id: String,
    mc_version: String,
    loader: String,
) -> Result<ProfileContentLock> {
    state
        .modrinth
        .install_project(&project_id, &state.instance_dir(&profile_id), &mc_version, &loader)
        .await
}

#[tauri::command]
async fn toggle_content(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    project_id: String,
    enabled: bool,
) -> Result<ProfileContentLock> {
    ModrinthClient::toggle_installed(&state.instance_dir(&profile_id), &project_id, enabled).await
}

#[tauri::command]
async fn remove_content(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    project_id: String,
) -> Result<ProfileContentLock> {
    ModrinthClient::remove_installed(&state.instance_dir(&profile_id), &project_id).await
}

#[tauri::command]
async fn load_client_profile(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
) -> Result<ClientProfile> {
    let primary = state.instance_dir(&profile_id).join("barium-client.json");
    let path = if primary.exists() {
        primary
    } else {
        state.instance_dir(&profile_id).join("kuzgun-client.json")
    };
    ClientProfile::load(&path).await
}

#[tauri::command]
async fn save_client_profile(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    config: ClientProfile,
    apply_options: bool,
) -> Result<()> {
    let dir = state.instance_dir(&profile_id);
    config.write_atomic(&dir.join("barium-client.json")).await?;
    if apply_options {
        config.apply_to_options_txt(&dir).await?;
    }
    Ok(())
}

#[tauri::command]
async fn install_client_perf_bundle(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    mc_version: String,
    loader: String,
) -> Result<BundleInstallResult> {
    let (lock, skipped) = install_performance_bundle(
        &state.modrinth,
        &state.instance_dir(&profile_id),
        &mc_version,
        &loader,
    )
    .await?;
    Ok(BundleInstallResult { lock, skipped })
}

#[tauri::command]
async fn set_discord_rpc(
    state: State<'_, Arc<AppState>>,
    enabled: bool,
    app_id: Option<String>,
) -> Result<()> {
    state.discord.configure(enabled, app_id).await;
    Ok(())
}

#[tauri::command]
async fn stop_instance(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
) -> Result<bool> {
    let stopped = state.processes.stop_game(&profile_id).await?;
    if stopped {
        state.discord.clear().await;
    }
    Ok(stopped)
}

#[tauri::command]
async fn launch_instance(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    req: LaunchRequest,
) -> Result<()> {
    let profile_id = req.profile_id.clone();
    let cancel_flag = match state.processes.begin_prepare(&profile_id).await {
        Ok(flag) => flag,
        Err(err) => {
            let _ = app.emit(
                "game-state",
                serde_json::json!({
                    "profileId": &profile_id,
                    "state": "failed",
                    "error": err.to_string(),
                }),
            );
            return Err(err);
        }
    };

    let _ = app.emit(
        "game-state",
        serde_json::json!({ "profileId": &profile_id, "state": "preparing" }),
    );
    let _ = app.emit(
        "launch-progress",
        serde_json::json!({ "percent": 5, "message": "Profil ve hesap doğrulanıyor..." }),
    );

    let result = run_launch_pipeline(app.clone(), state.inner().clone(), req, cancel_flag.clone()).await;
    state.processes.finish_prepare(&profile_id).await;

    if let Err(err) = &result {
        let was_cancelled = cancel_flag.load(Ordering::Relaxed);
        if was_cancelled {
            state.processes.set_idle().await;
        } else {
            state.processes.set_failed(&profile_id, err.to_string()).await;
        }
        let _ = app.emit(
            "game-state",
            serde_json::json!({
                "profileId": &profile_id,
                "state": if was_cancelled { "stopped" } else { "failed" },
                "error": if was_cancelled { None } else { Some(err.to_string()) },
            }),
        );
    }

    result
}

async fn run_launch_pipeline(
    app: AppHandle,
    state: Arc<AppState>,
    req: LaunchRequest,
    cancel: std::sync::Arc<std::sync::atomic::AtomicBool>,
) -> Result<()> {
    let emit_stage = |pct: u8, msg: &str| {
        let _ = app.emit("launch-progress", serde_json::json!({ "percent": pct, "message": msg }));
    };
    let state_stage = state.clone();
    let profile_id_stage = req.profile_id.clone();
    let record_stage = move |pct: u8, msg: String| {
        let st = state_stage.clone();
        let pid = profile_id_stage.clone();
        tokio::spawn(async move {
            st.processes.set_stage(&pid, pct, &msg).await;
        });
    };
    let check_cancel = || -> Result<()> {
        if cancel.load(Ordering::Relaxed) {
            Err(LauncherError::Process("Başlatma iptal edildi.".into()))
        } else {
            Ok(())
        }
    };

    let fast_verify = !req.verify_files.unwrap_or(false);

    let mut all_profiles = profiles::load_profiles(&state.profiles_path()).await?;
    let profile = all_profiles
        .iter()
        .find(|p| p.id == req.profile_id)
        .cloned()
        .ok_or_else(|| LauncherError::UnsupportedVersion("Profil bulunamadı.".into()))?;

    let mut accounts = auth::load_accounts(&state.accounts_path()).await?;
    let account = accounts
        .iter()
        .find(|a| a.id == req.account_id)
        .cloned()
        .ok_or_else(|| LauncherError::Auth("Geçerli bir hesap seçin.".into()))?;

    let preloaded_secret = match account.provider {
        AuthProvider::Offline => None,
        AuthProvider::ElyBy | AuthProvider::Microsoft => {
            Some(auth::load_secret(&account.id)?)
        }
    };

    check_cancel()?;

    let game_dir = state.instance_dir(&profile.id);
    let shared = state.shared_dir();
    let libraries_dir = shared.join("libraries");
    let assets_dir = shared.join("assets");
    let versions_dir = shared.join("versions").join(&profile.mc_version);
    let natives_dir = game_dir.join("natives");
    tokio::fs::create_dir_all(&natives_dir).await?;
    tokio::fs::create_dir_all(&versions_dir).await?;

    emit_stage(12, "Sürüm ve modloader manifestleri hazırlanıyor...");
    state.processes.set_stage(&req.profile_id, 12, "Sürüm ve modloader manifestleri hazırlanıyor...").await;
    let loader_ver = if profile.loader_version == "—" || profile.loader_version.is_empty() {
        None
    } else {
        Some(profile.loader_version.as_str())
    };
    let meta = state
        .manifest
        .resolve_merged_meta(&profile.mc_version, &profile.loader, loader_ver)
        .await?;

    check_cancel()?;

    let java_major = meta.java_major();
    let java_msg = format!("Java {java_major} kontrol ediliyor...");
    emit_stage(20, &java_msg);
    state.processes.set_stage(&req.profile_id, 20, &java_msg).await;
    let app_java = app.clone();
    let java_bin = ensure_java_runtime(&state.http, java_major, &state.runtimes_dir(), move |msg| {
        let _ = app_java.emit("launch-progress", serde_json::json!({ "percent": 22, "message": msg }));
    })
    .await?;

    check_cancel()?;

    // 1. Client JAR
    let client_jar = versions_dir.join(format!("{}.jar", profile.mc_version));
    let mut core_tasks = Vec::new();
    if let Some(dl) = &meta.downloads {
        core_tasks.push(DownloadTask {
            url: dl.client.url.clone(),
            destination: client_jar.clone(),
            expected_hash: dl.client.sha1.clone(),
            algo: HashAlgo::Sha1,
        });
    }

    // 2. OS kurallarına uyan kütüphaneler ve native arşivleri
    let mut classpath_jars: Vec<PathBuf> = Vec::new();
    let mut native_archives: Vec<PathBuf> = Vec::new();
    let native_os_key = current_native_classifier_key();

    for lib in &meta.libraries {
        if !rules_allow_current_os(&lib.rules) {
            continue;
        }

        if let Some(artifact) = lib.downloads.as_ref().and_then(|d| d.artifact.as_ref()) {
            let rel = artifact
                .path
                .clone()
                .or_else(|| maven_coord_to_path(&lib.name));
            if let Some(rel_path) = rel {
                let dest = libraries_dir.join(&rel_path);
                core_tasks.push(DownloadTask {
                    url: artifact.url.clone(),
                    destination: dest.clone(),
                    expected_hash: artifact.sha1.clone(),
                    algo: HashAlgo::Sha1,
                });
                classpath_jars.push(dest);
            }
        } else if let Some(rel_path) = maven_coord_to_path(&lib.name) {
            let base = lib
                .url
                .clone()
                .unwrap_or_else(|| "https://libraries.minecraft.net/".to_string());
            let dest = libraries_dir.join(&rel_path);
            core_tasks.push(DownloadTask {
                url: format!("{}/{rel_path}", base.trim_end_matches('/')),
                destination: dest.clone(),
                expected_hash: None,
                algo: HashAlgo::Sha1,
            });
            classpath_jars.push(dest);
        }

        if let Some(natives_map) = &lib.natives {
            if let Some(classifier_tpl) = natives_map.get(native_os_key) {
                let arch_bits = if cfg!(target_pointer_width = "64") { "64" } else { "32" };
                let classifier = classifier_tpl.replace("${arch}", arch_bits);
                if let Some(native_art) = lib
                    .downloads
                    .as_ref()
                    .and_then(|d| d.classifiers.as_ref())
                    .and_then(|c| c.get(&classifier))
                {
                    let rel = native_art.path.clone().unwrap_or_else(|| format!("natives/{classifier}.jar"));
                    let dest = libraries_dir.join(rel);
                    core_tasks.push(DownloadTask {
                        url: native_art.url.clone(),
                        destination: dest.clone(),
                        expected_hash: native_art.sha1.clone(),
                        algo: HashAlgo::Sha1,
                    });
                    native_archives.push(dest);
                }
            }
        }
    }

    let lib_msg = if fast_verify { "Kütüphaneler kontrol ediliyor..." } else { "Kütüphaneler doğrulanıyor (SHA-1)..." };
    emit_stage(28, lib_msg);
    state.processes.set_stage(&req.profile_id, 28, lib_msg).await;
    let app_dl = app.clone();
    let rec_dl = record_stage.clone();
    download_batch_with_cancel(state.http.clone(), core_tasks, 16, fast_verify, Some(cancel.clone()), move |done, total| {
        let pct = 28 + ((done as f32 / total as f32) * 32.0) as u8;
        let msg = format!("Kütüphane {done}/{total}");
        let _ = app_dl.emit(
            "launch-progress",
            serde_json::json!({ "percent": pct, "message": &msg }),
        );
        rec_dl(pct, msg);
    })
    .await?;

    check_cancel()?;

    // Native çıkartmayı damgalı & spawn_blocking ile hızlı yap
    let natives_stamp = natives_dir.join(format!(".barium-natives-{}", profile.mc_version));
    if !native_archives.is_empty() && (!fast_verify || !natives_stamp.exists()) {
        emit_stage(62, "Native kütüphaneler çıkartılıyor...");
        state.processes.set_stage(&req.profile_id, 62, "Native kütüphaneler çıkartılıyor...").await;
        let archives_owned = native_archives;
        let natives_dir_owned = natives_dir.clone();
        let stamp_owned = natives_stamp;
        tokio::task::spawn_blocking(move || -> Result<()> {
            for archive in archives_owned {
                if archive.exists() {
                    extract_natives_archive(&archive, &natives_dir_owned)?;
                }
            }
            let _ = std::fs::write(&stamp_owned, b"ok");
            Ok(())
        })
        .await
        .map_err(|e| LauncherError::Process(format!("Native çıkartma görevi hatası: {e}")))??;
    }

    check_cancel()?;

    // 3. Asset Index ve nesneleri
    let asset_index_id = if let Some(asset_ref) = &meta.asset_index {
        let idx_path = assets_dir.join("indexes").join(format!("{}.json", asset_ref.id));
        let dl_task = DownloadTask {
            url: asset_ref.url.clone(),
            destination: idx_path.clone(),
            expected_hash: Some(asset_ref.sha1.clone()),
            algo: HashAlgo::Sha1,
        };
        if fast_verify {
            download_verified_file_fast(&state.http, &dl_task).await?;
        } else {
            crate::core::downloader::download_verified_file(&state.http, &dl_task).await?;
        }

        let raw_idx = tokio::fs::read(&idx_path).await?;
        let parsed: AssetIndexFile = serde_json::from_slice(&raw_idx)?;
        let asset_tasks: Vec<DownloadTask> = parsed
            .objects
            .into_values()
            .map(|obj| {
                let prefix = &obj.hash[..2];
                DownloadTask {
                    url: format!("https://resources.download.minecraft.net/{prefix}/{}", obj.hash),
                    destination: assets_dir.join("objects").join(prefix).join(&obj.hash),
                    expected_hash: Some(obj.hash),
                    algo: HashAlgo::Sha1,
                }
            })
            .collect();

        let asset_msg = if fast_verify { "Oyun varlıkları kontrol ediliyor..." } else { "Oyun varlıkları doğrulanıyor..." };
        emit_stage(68, asset_msg);
        state.processes.set_stage(&req.profile_id, 68, asset_msg).await;
        let app_assets = app.clone();
        let rec_assets = record_stage.clone();
        download_batch_with_cancel(state.http.clone(), asset_tasks, 28, fast_verify, Some(cancel.clone()), move |done, total| {
            let pct = 68 + ((done as f32 / total as f32) * 24.0) as u8;
            let msg = format!("Varlık {done}/{total}");
            let _ = app_assets.emit(
                "launch-progress",
                serde_json::json!({ "percent": pct, "message": &msg }),
            );
            rec_assets(pct, msg);
        })
        .await?;
        asset_ref.id.clone()
    } else {
        profile.mc_version.clone()
    };

    check_cancel()?;

    // Barium Client düşük RAM ayarlarını otomatik yükle ve uygula (dosya yoksa varsayılan ultra500 uygulanır)
    let client_cfg_path = game_dir.join("barium-client.json");
    let client_cfg = if client_cfg_path.exists() {
        ClientProfile::load(&client_cfg_path).await.unwrap_or_default()
    } else {
        ClientProfile::default()
    };
    if client_cfg.auto_apply_on_launch {
        let _ = client_cfg.apply_to_options_txt(&game_dir).await;
    }

    let auto_trim_ram = if client_cfg_path.exists() {
        client_cfg.auto_trim_ram
    } else {
        req.auto_trim_ram.unwrap_or(false)
    };
    let strict_500 = if client_cfg_path.exists() {
        client_cfg.strict_500_mode
    } else {
        req.strict_500_mode.unwrap_or(true)
    };
    let ram_target_mb = if client_cfg_path.exists() {
        client_cfg.ram_target_mb
    } else {
        req.ram_target_mb.unwrap_or(500)
    }
    .clamp(384, 4096);
    let hard_ws_cap = if client_cfg_path.exists() {
        client_cfg.hard_ws_cap
    } else {
        req.hard_ws_cap.unwrap_or(false)
    };
    let low_jit_mem = if client_cfg_path.exists() {
        client_cfg.low_jit_mem
    } else {
        req.low_jit_mem.unwrap_or(false)
    };

    // Profile özel geçersiz kılmalar (strict_500_mode açıksa eski 2048 MB değerleri otomatik sıkıştırılır)
    let raw_max_ram = profile.custom_ram_mb.unwrap_or(req.max_ram_mb);
    let raw_min_ram = profile.custom_min_ram_mb.unwrap_or(req.min_ram_mb);
    let (max_ram, min_ram, effective_preset) = if strict_500 {
        let cap = raw_max_ram.min(ram_target_mb);
        (cap, raw_min_ram.min(64).min(cap), "ultra500")
    } else {
        (raw_max_ram, raw_min_ram.min(raw_max_ram), req.gc_preset.as_str())
    };
    let width = profile.custom_width.unwrap_or(req.width);
    let height = profile.custom_height.unwrap_or(req.height);
    let extra_args_str = profile
        .custom_extra_args
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(&req.extra_args);

    emit_stage(94, "JVM ve güvenlik ayarları hazırlanıyor...");
    state.processes.set_stage(&req.profile_id, 94, "JVM ve güvenlik ayarları hazırlanıyor...").await;
    let mut jvm_args = vec![
        format!("-Djava.library.path={}", natives_dir.to_string_lossy()),
        "-Dminecraft.launcher.brand=barium-launcher".to_string(),
        "-Dminecraft.launcher.version=1.0.0".to_string(),
    ];
    jvm_args.extend(build_gc_flags(min_ram, max_ram, effective_preset, low_jit_mem));

    let access_token = match account.provider {
        AuthProvider::Offline => "0".to_string(),
        AuthProvider::ElyBy => {
            if req.use_authlib_injector {
                emit_stage(95, "authlib-injector doğrulanıyor...");
                let jar = elyby::ensure_authlib_injector(&state.http, &state.runtimes_dir()).await?;
                jvm_args.extend(elyby::injector_jvm_args(&jar));
            }
            preloaded_secret
                .ok_or_else(|| LauncherError::Auth("Oturum bilgisi eksik.".into()))?
                .access_token
        }
        AuthProvider::Microsoft => preloaded_secret
            .ok_or_else(|| LauncherError::Auth("Oturum bilgisi eksik.".into()))?
            .access_token,
    };

    for token in extra_args_str.split_whitespace() {
        // Çakışan varsayılan bayrakları tekrarlama; strict_500 modunda özel -Xmx/-Xms engellenir.
        if strict_500 && (token.starts_with("-Xmx") || token.starts_with("-Xms")) {
            continue;
        }
        if !jvm_args.iter().any(|existing| existing.as_str() == token) {
            jvm_args.push(token.to_string());
        }
    }

    jvm_args.push("-cp".to_string());
    jvm_args.push(join_classpath(&classpath_jars, &client_jar));
    jvm_args.push(meta.main_class);

    let mut game_args = vec![
        "--username".into(),
        account.username,
        "--version".into(),
        profile.mc_version.clone(),
        "--gameDir".into(),
        game_dir.to_string_lossy().to_string(),
        "--assetsDir".into(),
        assets_dir.to_string_lossy().to_string(),
        "--assetIndex".into(),
        asset_index_id,
        "--uuid".into(),
        account.player_uuid,
        "--accessToken".into(),
        access_token,
        "--userType".into(),
        if account.provider == AuthProvider::Microsoft { "msa".into() } else { "legacy".into() },
        "--width".into(),
        width.to_string(),
        "--height".into(),
        height.to_string(),
    ];
    if req.fullscreen {
        game_args.push("--fullscreen".into());
    }
    jvm_args.extend(game_args);

    check_cancel()?;

    emit_stage(98, "Minecraft başlatılıyor...");
    state.processes.set_stage(&req.profile_id, 98, "Minecraft başlatılıyor...").await;
    let stamp = chrono::Utc::now().format("%Y-%m-%d %H:%M").to_string();
    if let Some(p) = all_profiles.iter_mut().find(|p| p.id == req.profile_id) {
        p.last_played = stamp.clone();
        let _ = profiles::save_profiles(&state.profiles_path(), &all_profiles).await;
    }
    if let Some(a) = accounts.iter_mut().find(|a| a.id == req.account_id) {
        a.last_used = stamp;
        let _ = auth::save_accounts(&state.accounts_path(), &accounts).await;
    }

    let rpc_enabled = req.discord_rpc_enabled.unwrap_or(true);
    let rpc_name = profile.name.clone();
    let rpc_loader = profile.loader.clone();
    let rpc_version = profile.mc_version.clone();
    state.discord.configure(rpc_enabled, req.discord_app_id).await;

    state
        .processes
        .spawn_game(
            app.clone(),
            state.discord.clone(),
            profile.id,
            java_bin,
            game_dir,
            jvm_args,
            MemTuneConfig {
                auto_trim_ram,
                ram_target_mb,
                hard_ws_cap,
            },
        )
        .await?;

    if rpc_enabled {
        state
            .discord
            .set_playing(&rpc_name, &rpc_version, &rpc_loader)
            .await;
    }
    emit_stage(100, "Oyun çalışıyor.");
    Ok(())
}

fn main() {
    tracing_subscriber::fmt::init();

    let http = reqwest::Client::builder()
        .user_agent("BariumLauncher/1.0.0")
        .pool_max_idle_per_host(8)
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(60))
        .build()
        .expect("HTTP istemcisi başlatılamadı");

    let data_dir = directories::ProjectDirs::from("org", "barium", "BariumLauncher")
        .map(|d| d.data_local_dir().to_path_buf())
        .unwrap_or_else(|| PathBuf::from("./barium-data"));

    let state = Arc::new(AppState {
        manifest: ManifestService::new(http.clone(), data_dir.join("cache")),
        modrinth: ModrinthClient::new(http.clone()),
        curseforge: CurseForgeProxyClient::from_env(http.clone()),
        processes: ProcessManager::default(),
        discord: DiscordRpc::default(),
        http,
        data_dir,
    });

    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            fetch_versions,
            fetch_loader_versions,
            list_profiles,
            create_profile,
            update_profile,
            duplicate_profile,
            delete_profile,
            open_profile_folder,
            open_data_folder,
            list_profile_assets,
            toggle_profile_file,
            delete_profile_asset,
            import_profile_file,
            get_running_profiles,
            get_launch_snapshot,
            trim_game_ram,
            list_accounts,
            add_offline_account,
            login_elyby,
            start_microsoft_login,
            finish_microsoft_login,
            remove_account,
            search_content,
            get_profile_lock,
            install_content,
            toggle_content,
            remove_content,
            load_client_profile,
            save_client_profile,
            install_client_perf_bundle,
            set_discord_rpc,
            launch_instance,
            stop_instance,
        ])
        .run(tauri::generate_context!())
        .expect("Barium Launcher çalıştırılamadı");
}
