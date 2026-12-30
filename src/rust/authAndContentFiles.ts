import { RustFileEntry } from '../types/launcher';

export const RUST_AUTH_CONTENT_FILES: RustFileEntry[] = [
  {
    path: 'src-tauri/src/auth/mod.rs',
    language: 'rust',
    group: 'Kimlik (auth)',
    summary: 'Tokensız accounts.json deposu, OS keyring okuma/yazma/silme ve standart UUIDv3 OfflinePlayer üretici.',
    content: `pub mod elyby;
pub mod microsoft;

use crate::error::{LauncherError, Result};
use chrono::{DateTime, Utc};
use md5::{Digest, Md5};
use serde::{Deserialize, Serialize};
use std::path::Path;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AuthProvider {
    Microsoft,
    ElyBy,
    Offline,
}

/// Diskte (accounts.json) güvenle tutulan tokensız hesap üst verisi.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountMeta {
    pub id: String,
    pub provider: AuthProvider,
    pub username: String,
    pub player_uuid: String,
    pub domain: String,
    pub last_used: String,
    pub expires_at: Option<DateTime<Utc>>,
}

/// Yalnızca işletim sistemi kasasında (Windows Credential Manager / Keychain) saklanan sırlar.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccountSecret {
    pub access_token: String,
    pub refresh_or_client_token: Option<String>,
}

pub fn save_secret(account_id: &str, secret: &AccountSecret) -> Result<()> {
    let entry = keyring::Entry::new("kuzgun-launcher", account_id)
        .map_err(|e| LauncherError::Keyring(e.to_string()))?;
    let json = serde_json::to_string(secret)?;
    entry
        .set_password(&json)
        .map_err(|e| LauncherError::Keyring(e.to_string()))
}

pub fn load_secret(account_id: &str) -> Result<AccountSecret> {
    let entry = keyring::Entry::new("kuzgun-launcher", account_id)
        .map_err(|e| LauncherError::Keyring(e.to_string()))?;
    let raw = entry
        .get_password()
        .map_err(|e| LauncherError::Keyring(e.to_string()))?;
    Ok(serde_json::from_str(&raw)?)
}

pub fn delete_secret(account_id: &str) -> Result<()> {
    let entry = keyring::Entry::new("kuzgun-launcher", account_id)
        .map_err(|e| LauncherError::Keyring(e.to_string()))?;
    let _ = entry.delete_credential();
    Ok(())
}

/// Minecraft standardı OfflinePlayer UUIDv3 (MD5 tabanlı) üretir.
pub fn offline_player_uuid(username: &str) -> String {
    let mut hasher = Md5::new();
    hasher.update(format!("OfflinePlayer:{username}").as_bytes());
    let mut bytes: [u8; 16] = hasher.finalize().into();
    bytes[6] = (bytes[6] & 0x0f) | 0x30; // version 3
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant IETF
    Uuid::from_bytes(bytes).to_string()
}

pub async fn load_accounts(path: &Path) -> Result<Vec<AccountMeta>> {
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = tokio::fs::read(path).await?;
    Ok(serde_json::from_slice(&raw)?)
}

pub async fn save_accounts(path: &Path, accounts: &[AccountMeta]) -> Result<()> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let temp = path.with_extension("json.tmp");
    let data = serde_json::to_vec_pretty(accounts)?;
    tokio::fs::write(&temp, data).await?;
    tokio::fs::rename(&temp, path).await?;
    Ok(())
}
`,
  },
  {
    path: 'src-tauri/src/auth/microsoft.rs',
    language: 'rust',
    group: 'Kimlik (auth)',
    summary: 'Microsoft Device Code başlatma, /token polling döngüsü, XBL -> XSTS -> MC Services zinciri ve yenileme.',
    content: `use crate::auth::{save_secret, AccountMeta, AccountSecret, AuthProvider};
use crate::error::{LauncherError, Result};
use chrono::{Duration, Utc};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceCodePrompt {
    pub user_code: String,
    pub device_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Debug, Deserialize)]
struct MsTokenResponse {
    access_token: String,
    refresh_token: String,
}

#[derive(Debug, Deserialize)]
struct MsTokenError {
    error: String,
    error_description: Option<String>,
}

#[derive(Debug, Deserialize)]
struct XboxResponse {
    #[serde(rename = "Token")]
    token: String,
    #[serde(rename = "DisplayClaims")]
    display_claims: DisplayClaims,
}

#[derive(Debug, Deserialize)]
struct DisplayClaims {
    xui: Vec<XuiClaim>,
}

#[derive(Debug, Deserialize)]
struct XuiClaim {
    uhs: String,
}

#[derive(Debug, Deserialize)]
struct McLoginResponse {
    access_token: String,
    expires_in: i64,
}

#[derive(Debug, Deserialize)]
struct McProfileResponse {
    id: String,
    name: String,
}

pub async fn start_device_code(http: &Client, azure_client_id: &str) -> Result<DeviceCodePrompt> {
    let params = [
        ("client_id", azure_client_id),
        ("scope", "XboxLive.signin offline_access"),
    ];

    Ok(http
        .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode")
        .form(&params)
        .send()
        .await?
        .error_for_status()?
        .json::<DeviceCodePrompt>()
        .await?)
}

/// Kullanıcı tarayıcıda kodu onaylayana kadar /token uç noktasını yoklar (polling).
pub async fn poll_device_code_and_login(
    http: &Client,
    azure_client_id: &str,
    device_code: &str,
    mut interval_secs: u64,
    expires_in_secs: u64,
) -> Result<AccountMeta> {
    let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(expires_in_secs);

    let ms_tokens = loop {
        if tokio::time::Instant::now() >= deadline {
            return Err(LauncherError::Auth("Microsoft cihaz kodu süresi doldu.".into()));
        }

        tokio::time::sleep(std::time::Duration::from_secs(interval_secs.max(3))).await;

        let resp = http
            .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/token")
            .form(&[
                ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
                ("client_id", azure_client_id),
                ("device_code", device_code),
            ])
            .send()
            .await?;

        if resp.status().is_success() {
            break resp.json::<MsTokenResponse>().await?;
        }

        let err_body: MsTokenError = resp.json().await.map_err(|_| {
            LauncherError::Auth("Microsoft token yanıtı okunamadı.".into())
        })?;

        match err_body.error.as_str() {
            "authorization_pending" => continue,
            "slow_down" => {
                interval_secs += 3;
                continue;
            }
            _ => {
                return Err(LauncherError::Auth(
                    err_body.error_description.unwrap_or(err_body.error),
                ));
            }
        }
    };

    exchange_ms_tokens(http, ms_tokens, None).await
}

pub async fn refresh_microsoft_session(
    http: &Client,
    account_id: &str,
    azure_client_id: &str,
    refresh_token: &str,
) -> Result<AccountMeta> {
    let ms_tokens: MsTokenResponse = http
        .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/token")
        .form(&[
            ("grant_type", "refresh_token"),
            ("client_id", azure_client_id),
            ("refresh_token", refresh_token),
        ])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    exchange_ms_tokens(http, ms_tokens, Some(account_id.to_string())).await
}

async fn exchange_ms_tokens(
    http: &Client,
    ms: MsTokenResponse,
    existing_id: Option<String>,
) -> Result<AccountMeta> {
    let xbl: XboxResponse = http
        .post("https://user.auth.xboxlive.com/user/authenticate")
        .json(&serde_json::json!({
            "Properties": {
                "AuthMethod": "RPS",
                "SiteName": "user.auth.xboxlive.com",
                "RpsTicket": format!("d={}", ms.access_token)
            },
            "RelyingParty": "http://auth.xboxlive.com",
            "TokenType": "JWT"
        }))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let uhs = xbl
        .display_claims
        .xui
        .first()
        .ok_or_else(|| LauncherError::Auth("Xbox Live UHS bilgisi eksik.".into()))?
        .uhs
        .clone();

    let xsts: XboxResponse = http
        .post("https://xsts.auth.xboxlive.com/xsts/authorize")
        .json(&serde_json::json!({
            "Properties": {
                "SandboxId": "RETAIL",
                "UserTokens": [xbl.token]
            },
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT"
        }))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let mc_login: McLoginResponse = http
        .post("https://api.minecraftservices.com/authentication/login_with_xbox")
        .json(&serde_json::json!({
            "identityToken": format!("XBL3.0 x={uhs};{}", xsts.token)
        }))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let profile: McProfileResponse = http
        .get("https://api.minecraftservices.com/minecraft/profile")
        .bearer_auth(&mc_login.access_token)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let account_id = existing_id.unwrap_or_else(|| Uuid::new_v4().to_string());
    save_secret(
        &account_id,
        &AccountSecret {
            access_token: mc_login.access_token,
            refresh_or_client_token: Some(ms.refresh_token),
        },
    )?;

    Ok(AccountMeta {
        id: account_id,
        provider: AuthProvider::Microsoft,
        username: profile.name,
        player_uuid: profile.id,
        domain: "Microsoft OAuth2".to_string(),
        last_used: Utc::now().format("%Y-%m-%d %H:%M").to_string(),
        expires_at: Some(Utc::now() + Duration::seconds(mc_login.expires_in)),
    })
}
`,
  },
  {
    path: 'src-tauri/src/auth/elyby.rs',
    language: 'rust',
    group: 'Kimlik (auth)',
    summary: 'Ely.by /authenticate, /refresh, /invalidate ve SHA-256 doğrulamalı authlib-injector.jar indiricisi.',
    content: `use crate::auth::{save_secret, AccountMeta, AccountSecret, AuthProvider};
use crate::core::downloader::{download_verified_file, DownloadTask, HashAlgo};
use crate::error::{LauncherError, Result};
use chrono::Utc;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use uuid::Uuid;

const ELYBY_AUTH_BASE: &str = "https://authserver.ely.by/auth";
const AUTHLIB_LATEST_META: &str = "https://authlib-injector.yushi.moe/artifact/latest.json";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Agent<'a> {
    name: &'a str,
    version: u8,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AuthenticateRequest<'a> {
    agent: Agent<'a>,
    username: &'a str,
    password: &'a str,
    client_token: &'a str,
    request_user: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProfilePayload {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AuthenticateResponse {
    access_token: String,
    client_token: String,
    selected_profile: ProfilePayload,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TokenPairRequest<'a> {
    access_token: &'a str,
    client_token: &'a str,
}

#[derive(Debug, Deserialize)]
struct AuthlibArtifactMeta {
    download_url: String,
    checksums: AuthlibChecksums,
}

#[derive(Debug, Deserialize)]
struct AuthlibChecksums {
    sha256: String,
}

pub async fn authenticate(http: &Client, username: &str, password: &str) -> Result<AccountMeta> {
    let client_token = Uuid::new_v4().to_string();
    let res = http
        .post(format!("{ELYBY_AUTH_BASE}/authenticate"))
        .json(&AuthenticateRequest {
            agent: Agent { name: "Minecraft", version: 1 },
            username,
            password,
            client_token: &client_token,
            request_user: true,
        })
        .send()
        .await?;

    if !res.status().is_success() {
        let detail = res.text().await.unwrap_or_default();
        return Err(LauncherError::Auth(format!(
            "Ely.by girişi reddedildi (2FA açıksa uygulama parolası gerekir): {detail}"
        )));
    }

    let data: AuthenticateResponse = res.json().await?;
    let account_id = Uuid::new_v4().to_string();

    save_secret(
        &account_id,
        &AccountSecret {
            access_token: data.access_token,
            refresh_or_client_token: Some(data.client_token),
        },
    )?;

    Ok(AccountMeta {
        id: account_id,
        provider: AuthProvider::ElyBy,
        username: data.selected_profile.name,
        player_uuid: data.selected_profile.id,
        domain: "authserver.ely.by".to_string(),
        last_used: Utc::now().format("%Y-%m-%d %H:%M").to_string(),
        expires_at: None,
    })
}

pub async fn refresh_tokens(
    http: &Client,
    account_id: &str,
    access_token: &str,
    client_token: &str,
) -> Result<AccountSecret> {
    let res = http
        .post(format!("{ELYBY_AUTH_BASE}/refresh"))
        .json(&TokenPairRequest { access_token, client_token })
        .send()
        .await?;

    if !res.status().is_success() {
        return Err(LauncherError::Auth("Ely.by oturum belirteci yenilenemedi.".into()));
    }

    let data: AuthenticateResponse = res.json().await?;
    let next = AccountSecret {
        access_token: data.access_token,
        refresh_or_client_token: Some(data.client_token),
    };
    save_secret(account_id, &next)?;
    Ok(next)
}

pub async fn invalidate(http: &Client, access_token: &str, client_token: &str) -> Result<()> {
    let _ = http
        .post(format!("{ELYBY_AUTH_BASE}/invalidate"))
        .json(&TokenPairRequest { access_token, client_token })
        .send()
        .await;
    Ok(())
}

/// Resmi authlib-injector.jar dosyasını SHA-256 doğrulayarak indirir ve yolunu döner.
pub async fn ensure_authlib_injector(http: &Client, runtimes_dir: &Path) -> Result<PathBuf> {
    let target = runtimes_dir.join("authlib-injector.jar");
    let meta_resp = http.get(AUTHLIB_LATEST_META).send().await;

    match meta_resp {
        Ok(resp) if resp.status().is_success() => {
            let meta: AuthlibArtifactMeta = resp.json().await?;
            download_verified_file(
                http,
                &DownloadTask {
                    url: meta.download_url,
                    destination: target.clone(),
                    expected_hash: Some(meta.checksums.sha256),
                    algo: HashAlgo::Sha256,
                },
            )
            .await?;
            Ok(target)
        }
        _ if target.exists() => Ok(target),
        Err(e) => Err(e.into()),
        Ok(r) => Err(r.error_for_status().unwrap_err().into()),
    }
}

pub fn injector_jvm_args(jar_path: &Path) -> Vec<String> {
    vec![
        format!("-javaagent:{}=ely.by", jar_path.to_string_lossy()),
        "-Dauthlibinjector.side=client".to_string(),
    ]
}
`,
  },
  {
    path: 'src-tauri/src/content/mod.rs',
    language: 'rust',
    group: 'İçerik (content)',
    summary: 'Modrinth v2 kurulum/kaldırma/lockfile ve CurseForge proxy adaptörü.',
    content: `pub mod curseforge;
pub mod models;
pub mod modrinth;
`,
  },
  {
    path: 'src-tauri/src/content/models.rs',
    language: 'rust',
    group: 'İçerik (content)',
    summary: 'Profil bazlı kuzgun.lock.json veri modeli ve atomik okuma/yazma.',
    content: `use crate::error::Result;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ContentKind {
    Mod,
    ResourcePack,
    ShaderPack,
    DataPack,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentSearchHit {
    pub project_id: String,
    pub slug: String,
    pub title: String,
    pub author: String,
    pub description: String,
    pub downloads: u64,
    pub kind: ContentKind,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledContentEntry {
    pub project_id: String,
    pub title: String,
    pub version_id: String,
    pub version_number: String,
    pub filename: String,
    pub kind: ContentKind,
    pub sha512: String,
    pub enabled: bool,
    pub dependencies: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileContentLock {
    pub mc_version: String,
    pub loader: String,
    pub entries: BTreeMap<String, InstalledContentEntry>,
}

impl ContentKind {
    pub fn target_dir(&self) -> &'static str {
        match self {
            ContentKind::Mod => "mods",
            ContentKind::ResourcePack => "resourcepacks",
            ContentKind::ShaderPack => "shaderpacks",
            ContentKind::DataPack => "datapacks",
        }
    }

    pub fn from_api(value: &str) -> Self {
        match value {
            "resourcepack" => ContentKind::ResourcePack,
            "shader" | "shaderpack" => ContentKind::ShaderPack,
            "datapack" => ContentKind::DataPack,
            _ => ContentKind::Mod,
        }
    }
}

impl ProfileContentLock {
    pub async fn load(path: &Path) -> Result<Self> {
        if !path.exists() {
            return Ok(Self::default());
        }
        let raw = tokio::fs::read(path).await?;
        Ok(serde_json::from_slice(&raw)?)
    }

    pub async fn save_atomic(&self, path: &Path) -> Result<()> {
        if let Some(parent) = path.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        let temp = path.with_extension("json.tmp");
        let bytes = serde_json::to_vec_pretty(self)?;
        tokio::fs::write(&temp, bytes).await?;
        tokio::fs::rename(&temp, path).await?;
        Ok(())
    }
}
`,
  },
  {
    path: 'src-tauri/src/content/modrinth.rs',
    language: 'rust',
    group: 'İçerik (content)',
    summary: 'Modrinth v2 arama, sürüm eşleme, bağımlılık çözümleme, SHA-512 indirme ve .disabled aç/kapa.',
    content: `use crate::content::models::{
    ContentKind, ContentSearchHit, InstalledContentEntry, ProfileContentLock,
};
use crate::core::downloader::{download_verified_file, DownloadTask, HashAlgo};
use crate::error::{LauncherError, Result};
use reqwest::Client;
use serde::Deserialize;
use std::path::Path;

const MODRINTH_API: &str = "https://api.modrinth.com/v2";

#[derive(Debug, Deserialize)]
struct SearchResponse {
    hits: Vec<ModrinthHit>,
}

#[derive(Debug, Deserialize)]
struct ModrinthHit {
    project_id: String,
    slug: String,
    title: String,
    author: String,
    description: String,
    downloads: u64,
    project_type: String,
}

#[derive(Debug, Deserialize)]
struct ProjectMeta {
    id: String,
    title: String,
    project_type: String,
}

#[derive(Debug, Deserialize)]
struct ProjectVersion {
    id: String,
    version_number: String,
    files: Vec<VersionFile>,
    #[serde(default)]
    dependencies: Vec<VersionDependency>,
}

#[derive(Debug, Deserialize)]
struct VersionFile {
    url: String,
    filename: String,
    primary: bool,
    hashes: FileHashes,
}

#[derive(Debug, Deserialize)]
struct FileHashes {
    sha512: Option<String>,
}

#[derive(Debug, Deserialize)]
struct VersionDependency {
    project_id: Option<String>,
    dependency_type: String,
}

pub struct ModrinthClient {
    http: Client,
}

impl ModrinthClient {
    pub fn new(http: Client) -> Self {
        Self { http }
    }

    pub async fn search(
        &self,
        query: &str,
        mc_version: &str,
        loader: &str,
        kind: &str,
        limit: usize,
    ) -> Result<Vec<ContentSearchHit>> {
        let mut facets = vec![format!("[\\"versions:{mc_version}\\"]")];
        if kind != "all" {
            let api_kind = if kind == "shaderpack" { "shader" } else { kind };
            facets.push(format!("[\\"project_type:{api_kind}\\"]"));
        }
        if (kind == "mod" || kind == "all") && loader != "vanilla" && !loader.is_empty() {
            if kind == "mod" {
                facets.push(format!("[\\"categories:{loader}\\"]"));
            }
        }

        let facet_param = format!("[{}]", facets.join(","));
        let res: SearchResponse = self
            .http
            .get(format!("{MODRINTH_API}/search"))
            .query(&[
                ("query", query),
                ("facets", &facet_param),
                ("limit", &limit.to_string()),
            ])
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;

        Ok(res
            .hits
            .into_iter()
            .map(|h| ContentSearchHit {
                project_id: h.project_id,
                slug: h.slug,
                title: h.title,
                author: h.author,
                description: h.description,
                downloads: h.downloads,
                kind: ContentKind::from_api(&h.project_type),
                source: "modrinth".to_string(),
            })
            .collect())
    }

    /// Proje + zorunlu bağımlılıklarını SHA-512 doğrulayarak profile kurar ve kuzgun.lock.json günceller.
    pub async fn install_project(
        &self,
        project_id_or_slug: &str,
        game_dir: &Path,
        mc_version: &str,
        loader: &str,
    ) -> Result<ProfileContentLock> {
        let lock_path = game_dir.join("kuzgun.lock.json");
        let mut lock = ProfileContentLock::load(&lock_path).await?;
        lock.mc_version = mc_version.to_string();
        lock.loader = loader.to_string();

        let mut queue = vec![project_id_or_slug.to_string()];
        let mut visited = std::collections::HashSet::new();

        while let Some(target) = queue.pop() {
            if !visited.insert(target.clone()) {
                continue;
            }

            let project: ProjectMeta = self
                .http
                .get(format!("{MODRINTH_API}/project/{target}"))
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;

            if lock.entries.contains_key(&project.id) {
                continue;
            }

            let kind = ContentKind::from_api(&project.project_type);
            let game_versions = serde_json::to_string(&vec![mc_version])?;
            let loaders_json = if kind == ContentKind::Mod && loader != "vanilla" {
                Some(serde_json::to_string(&vec![loader])?)
            } else {
                None
            };

            let mut req = self
                .http
                .get(format!("{MODRINTH_API}/project/{}/version", project.id))
                .query(&[("game_versions", game_versions)]);
            if let Some(lq) = loaders_json {
                req = req.query(&[("loaders", lq)]);
            }

            let versions: Vec<ProjectVersion> =
                req.send().await?.error_for_status()?.json().await?;
            let version = versions.into_iter().next().ok_or_else(|| {
                LauncherError::UnsupportedVersion(format!(
                    "{} için {mc_version} ({loader}) uyumlu dosya yok.",
                    project.title
                ))
            })?;

            let file = version
                .files
                .iter()
                .find(|f| f.primary)
                .or_else(|| version.files.first())
                .ok_or_else(|| LauncherError::Process("İndirilebilir dosya bulunamadı.".into()))?;

            let dest = game_dir.join(kind.target_dir()).join(&file.filename);
            download_verified_file(
                &self.http,
                &DownloadTask {
                    url: file.url.clone(),
                    destination: dest,
                    expected_hash: file.hashes.sha512.clone(),
                    algo: HashAlgo::Sha512,
                },
            )
            .await?;

            let mut dep_ids = Vec::new();
            for dep in &version.dependencies {
                if dep.dependency_type == "required" {
                    if let Some(pid) = &dep.project_id {
                        dep_ids.push(pid.clone());
                        queue.push(pid.clone());
                    }
                }
            }

            lock.entries.insert(
                project.id.clone(),
                InstalledContentEntry {
                    project_id: project.id,
                    title: project.title,
                    version_id: version.id,
                    version_number: version.version_number,
                    filename: file.filename.clone(),
                    kind,
                    sha512: file.hashes.sha512.clone().unwrap_or_default(),
                    enabled: true,
                    dependencies: dep_ids,
                },
            );
        }

        lock.save_atomic(&lock_path).await?;
        Ok(lock)
    }

    pub async fn toggle_installed(
        game_dir: &Path,
        project_id: &str,
        enabled: bool,
    ) -> Result<ProfileContentLock> {
        let lock_path = game_dir.join("kuzgun.lock.json");
        let mut lock = ProfileContentLock::load(&lock_path).await?;

        if let Some(entry) = lock.entries.get_mut(project_id) {
            let folder = game_dir.join(entry.kind.target_dir());
            let active_path = folder.join(&entry.filename);
            let disabled_path = folder.join(format!("{}.disabled", entry.filename));

            if enabled && disabled_path.exists() {
                tokio::fs::rename(&disabled_path, &active_path).await?;
            } else if !enabled && active_path.exists() {
                tokio::fs::rename(&active_path, &disabled_path).await?;
            }
            entry.enabled = enabled;
        }

        lock.save_atomic(&lock_path).await?;
        Ok(lock)
    }

    pub async fn remove_installed(game_dir: &Path, project_id: &str) -> Result<ProfileContentLock> {
        let lock_path = game_dir.join("kuzgun.lock.json");
        let mut lock = ProfileContentLock::load(&lock_path).await?;

        if let Some(entry) = lock.entries.remove(project_id) {
            let folder = game_dir.join(entry.kind.target_dir());
            let _ = tokio::fs::remove_file(folder.join(&entry.filename)).await;
            let _ = tokio::fs::remove_file(folder.join(format!("{}.disabled", entry.filename))).await;
        }

        lock.save_atomic(&lock_path).await?;
        Ok(lock)
    }
}
`,
  },
  {
    path: 'src-tauri/src/content/curseforge.rs',
    language: 'rust',
    group: 'İçerik (content)',
    summary: 'API anahtarını istemci ikili dosyasına gömmeyen yapılandırılabilir CurseForge proxy adaptörü.',
    content: `use crate::content::models::ContentSearchHit;
use crate::error::{LauncherError, Result};
use reqwest::Client;

/// CurseForge API anahtarı güvenlik nedeniyle masaüstü .exe içine gömülmez.
/// İstenirse KUZGUN_CF_PROXY_URL ortam değişkeniyle kendi ince proxy servisinize bağlanır.
pub struct CurseForgeProxyClient {
    http: Client,
    proxy_base: Option<String>,
}

impl CurseForgeProxyClient {
    pub fn from_env(http: Client) -> Self {
        let proxy_base = std::env::var("KUZGUN_CF_PROXY_URL")
            .ok()
            .filter(|s| !s.trim().is_empty());
        Self { http, proxy_base }
    }

    pub async fn search(
        &self,
        query: &str,
        mc_version: &str,
        loader: &str,
    ) -> Result<Vec<ContentSearchHit>> {
        let Some(base) = &self.proxy_base else {
            return Err(LauncherError::Process(
                "CurseForge proxy URL tanımlı değil (KUZGUN_CF_PROXY_URL).".into(),
            ));
        };

        Ok(self
            .http
            .get(format!("{}/search", base.trim_end_matches('/')))
            .query(&[
                ("query", query),
                ("gameVersion", mc_version),
                ("loader", loader),
            ])
            .send()
            .await?
            .error_for_status()?
            .json::<Vec<ContentSearchHit>>()
            .await?)
    }
}
`,
  },
];
