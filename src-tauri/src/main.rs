#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod auth;
mod client;
mod content;
mod core;
mod error;
mod profiles;

use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

use crate::auth::{elyby, microsoft, AccountMeta, AuthProvider};
use crate::client::profile::{install_performance_bundle, ClientProfile};
use crate::content::curseforge::CurseForgeProxyClient;
use crate::content::models::{ContentSearchHit, ProfileContentLock};
use crate::content::modrinth::ModrinthClient;
use crate::core::downloader::{download_batch, extract_natives_archive, DownloadTask, HashAlgo};
use crate::core::java::ensure_java_runtime;
use crate::core::jvm::{build_gc_flags, join_classpath, ProcessManager};
use crate::core::manifest::{
    current_native_classifier_key, maven_coord_to_path, rules_allow_current_os, AssetIndexFile,
    ManifestService, VersionSummary,
};
use crate::error::{LauncherError, Result};
use crate::profiles::LauncherProfile;

pub struct AppState {
    pub http: reqwest::Client,
    pub data_dir: PathBuf,
    pub manifest: ManifestService,
    pub modrinth: ModrinthClient,
    pub curseforge: CurseForgeProxyClient,
    pub processes: ProcessManager,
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
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BundleInstallResult {
    lock: ProfileContentLock,
    skipped: Vec<String>,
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
async fn list_profiles(state: State<'_, Arc<AppState>>) -> Result<Vec<LauncherProfile>> {
    profiles::load_profiles(&state.profiles_path()).await
}

#[tauri::command]
async fn create_profile(
    state: State<'_, Arc<AppState>>,
    name: String,
    mc_version: String,
    loader: String,
    loader_version: String,
    description: String,
) -> Result<Vec<LauncherProfile>> {
    let mut list = profiles::load_profiles(&state.profiles_path()).await?;
    let id = format!("prof-{}", Uuid::new_v4().simple());
    let game_dir = state.instance_dir(&id);
    tokio::fs::create_dir_all(&game_dir).await?;
    list.insert(
        0,
        LauncherProfile {
            id,
            name,
            mc_version,
            loader,
            loader_version,
            game_dir: game_dir.to_string_lossy().to_string(),
            last_played: "Henüz açılmadı".into(),
            description,
        },
    );
    profiles::save_profiles(&state.profiles_path(), &list).await?;
    Ok(list)
}

#[tauri::command]
async fn delete_profile(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
) -> Result<Vec<LauncherProfile>> {
    let mut list = profiles::load_profiles(&state.profiles_path()).await?;
    list.retain(|p| p.id != profile_id);
    profiles::save_profiles(&state.profiles_path(), &list).await?;
    Ok(list)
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
        domain: "Yerel (OfflinePlayer UUIDv3)".into(),
        last_used: chrono::Utc::now().format("%Y-%m-%d %H:%M").to_string(),
        expires_at: None,
    });
    auth::save_accounts(&state.accounts_path(), &list).await?;
    Ok(list)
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
    Ok(list)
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
    Ok(list)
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
    Ok(list)
}

#[tauri::command]
async fn search_content(
    state: State<'_, Arc<AppState>>,
    query: String,
    mc_version: String,
    loader: String,
    kind: String,
    source: String,
) -> Result<Vec<ContentSearchHit>> {
    if source == "curseforge" {
        return state.curseforge.search(&query, &mc_version, &loader).await;
    }
    state.modrinth.search(&query, &mc_version, &loader, &kind, 24).await
}

#[tauri::command]
async fn get_profile_lock(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
) -> Result<ProfileContentLock> {
    ProfileContentLock::load(&state.instance_dir(&profile_id).join("kuzgun.lock.json")).await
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
    ClientProfile::load(&state.instance_dir(&profile_id).join("kuzgun-client.json")).await
}

#[tauri::command]
async fn save_client_profile(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    config: ClientProfile,
    apply_options: bool,
) -> Result<()> {
    let dir = state.instance_dir(&profile_id);
    config.write_atomic(&dir.join("kuzgun-client.json")).await?;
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
async fn stop_instance(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
) -> Result<bool> {
    state.processes.stop_game(&profile_id).await
}

#[tauri::command]
async fn launch_instance(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    req: LaunchRequest,
) -> Result<()> {
    let emit_stage = |pct: u8, msg: &str| {
        let _ = app.emit("launch-progress", serde_json::json!({ "percent": pct, "message": msg }));
    };

    let all_profiles = profiles::load_profiles(&state.profiles_path()).await?;
    let profile = all_profiles
        .iter()
        .find(|p| p.id == req.profile_id)
        .cloned()
        .ok_or_else(|| LauncherError::UnsupportedVersion("Profil bulunamadı.".into()))?;

    let accounts = auth::load_accounts(&state.accounts_path()).await?;
    let account = accounts
        .iter()
        .find(|a| a.id == req.account_id)
        .cloned()
        .ok_or_else(|| LauncherError::Auth("Geçerli bir hesap seçin.".into()))?;

    let game_dir = state.instance_dir(&profile.id);
    let shared = state.shared_dir();
    let libraries_dir = shared.join("libraries");
    let assets_dir = shared.join("assets");
    let versions_dir = shared.join("versions").join(&profile.mc_version);
    let natives_dir = game_dir.join("natives");
    tokio::fs::create_dir_all(&natives_dir).await?;
    tokio::fs::create_dir_all(&versions_dir).await?;

    emit_stage(8, "Sürüm ve modloader manifestleri birleştiriliyor...");
    let loader_ver = if profile.loader_version == "—" || profile.loader_version.is_empty() {
        None
    } else {
        Some(profile.loader_version.as_str())
    };
    let meta = state
        .manifest
        .resolve_merged_meta(&profile.mc_version, &profile.loader, loader_ver)
        .await?;

    let java_major = meta.java_major();
    emit_stage(18, &format!("Java {java_major} çalışma zamanı kontrol ediliyor..."));
    let java_bin = ensure_java_runtime(&state.http, java_major, &state.runtimes_dir()).await?;

    // 1. Client JAR indirme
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

    emit_stage(30, "Oyun ve kütüphane dosyaları indiriliyor (SHA-1)...");
    let app_dl = app.clone();
    download_batch(state.http.clone(), core_tasks, 12, move |done, total| {
        let pct = 30 + ((done as f32 / total as f32) * 32.0) as u8;
        let _ = app_dl.emit(
            "launch-progress",
            serde_json::json!({ "percent": pct, "message": format!("Kütüphane {done}/{total}") }),
        );
    })
    .await?;

    emit_stage(64, "Native kütüphaneler çıkartılıyor...");
    for archive in native_archives {
        if archive.exists() {
            extract_natives_archive(&archive, &natives_dir)?;
        }
    }

    // 3. Asset Index ve nesneleri
    let asset_index_id = if let Some(asset_ref) = &meta.asset_index {
        let idx_path = assets_dir.join("indexes").join(format!("{}.json", asset_ref.id));
        crate::core::downloader::download_verified_file(
            &state.http,
            &DownloadTask {
                url: asset_ref.url.clone(),
                destination: idx_path.clone(),
                expected_hash: Some(asset_ref.sha1.clone()),
                algo: HashAlgo::Sha1,
            },
        )
        .await?;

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

        emit_stage(68, "Oyun varlıkları (ses/doku) doğrulanıyor...");
        let app_assets = app.clone();
        download_batch(state.http.clone(), asset_tasks, 24, move |done, total| {
            let pct = 68 + ((done as f32 / total as f32) * 24.0) as u8;
            let _ = app_assets.emit(
                "launch-progress",
                serde_json::json!({ "percent": pct, "message": format!("Varlık {done}/{total}") }),
            );
        })
        .await?;
        asset_ref.id.clone()
    } else {
        profile.mc_version.clone()
    };

    // 4. Kimlik token + Ely.by authlib-injector
    let mut jvm_args = vec![
        format!("-Djava.library.path={}", natives_dir.to_string_lossy()),
        "-Dminecraft.launcher.brand=kuzgun-launcher".to_string(),
        "-Dminecraft.launcher.version=0.5.0".to_string(),
    ];
    jvm_args.extend(build_gc_flags(req.min_ram_mb, req.max_ram_mb, &req.gc_preset));

    let access_token = match account.provider {
        AuthProvider::Offline => "0".to_string(),
        AuthProvider::ElyBy => {
            if req.use_authlib_injector {
                emit_stage(94, "authlib-injector doğrulanıyor...");
                let jar = elyby::ensure_authlib_injector(&state.http, &state.runtimes_dir()).await?;
                jvm_args.extend(elyby::injector_jvm_args(&jar));
            }
            let secret = auth::load_secret(&account.id)?;
            secret.access_token
        }
        AuthProvider::Microsoft => {
            let secret = auth::load_secret(&account.id)?;
            secret.access_token
        }
    };

    for token in req.extra_args.split_whitespace() {
        jvm_args.push(token.to_string());
    }

    // 5. Classpath ve oyun argümanları
    jvm_args.push("-cp".to_string());
    jvm_args.push(join_classpath(&classpath_jars, &client_jar));
    jvm_args.push(meta.main_class);

    let mut game_args = vec![
        "--username".into(),
        account.username,
        "--version".into(),
        profile.mc_version,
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
        req.width.to_string(),
        "--height".into(),
        req.height.to_string(),
    ];
    if req.fullscreen {
        game_args.push("--fullscreen".into());
    }
    jvm_args.extend(game_args);

    emit_stage(98, "Minecraft süreci başlatılıyor...");
    state
        .processes
        .spawn_game(app.clone(), profile.id, java_bin, game_dir, jvm_args)
        .await?;
    emit_stage(100, "Oyun çalışıyor.");
    Ok(())
}

fn main() {
    tracing_subscriber::fmt::init();

    let http = reqwest::Client::builder()
        .user_agent("KuzgunLauncher/0.5.0")
        .pool_max_idle_per_host(24)
        .build()
        .expect("HTTP istemcisi başlatılamadı");

    let data_dir = directories::ProjectDirs::from("org", "kuzgun", "KuzgunLauncher")
        .map(|d| d.data_local_dir().to_path_buf())
        .unwrap_or_else(|| PathBuf::from("./kuzgun-data"));

    let state = Arc::new(AppState {
        manifest: ManifestService::new(http.clone(), data_dir.join("cache")),
        modrinth: ModrinthClient::new(http.clone()),
        curseforge: CurseForgeProxyClient::from_env(http.clone()),
        processes: ProcessManager::default(),
        http,
        data_dir,
    });

    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            fetch_versions,
            list_profiles,
            create_profile,
            delete_profile,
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
            launch_instance,
            stop_instance,
        ])
        .run(tauri::generate_context!())
        .expect("Kuzgun Launcher çalıştırılamadı");
}
