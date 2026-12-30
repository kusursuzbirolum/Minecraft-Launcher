import { RustFileEntry } from '../types/launcher';

export const RUST_CORE_FILES: RustFileEntry[] = [
  {
    path: 'src-tauri/src/core/mod.rs',
    language: 'rust',
    group: 'Çekirdek (core)',
    summary: 'Manifest birleştirme, indirme motoru, Java yöneticisi ve JVM süreç kontrolü.',
    content: `pub mod downloader;
pub mod java;
pub mod jvm;
pub mod manifest;
`,
  },
  {
    path: 'src-tauri/src/core/manifest.rs',
    language: 'rust',
    group: 'Çekirdek (core)',
    summary: 'Canlı Mojang manifesti, Fabric/Quilt/NeoForge/Forge inherits_from birleştirmesi ve OsRule filtresi.',
    content: `use crate::error::{LauncherError, Result};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;

const MOJANG_MANIFEST_V2: &str =
    "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct VersionManifest {
    pub latest: LatestVersions,
    pub versions: Vec<VersionSummary>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct LatestVersions {
    pub release: String,
    pub snapshot: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionSummary {
    pub id: String,
    #[serde(rename = "type")]
    pub version_type: String,
    pub url: String,
    pub release_time: String,
    pub sha1: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionMeta {
    pub id: String,
    pub inherits_from: Option<String>,
    pub main_class: String,
    pub java_version: Option<JavaRequirement>,
    pub downloads: Option<VersionDownloads>,
    #[serde(default)]
    pub libraries: Vec<LibraryEntry>,
    pub asset_index: Option<AssetIndexRef>,
    pub arguments: Option<VersionArguments>,
    pub minecraft_arguments: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaRequirement {
    pub component: String,
    pub major_version: u8,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct VersionDownloads {
    pub client: ArtifactRef,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ArtifactRef {
    pub sha1: Option<String>,
    pub size: Option<u64>,
    pub url: String,
    pub path: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct LibraryEntry {
    pub name: String,
    pub url: Option<String>,
    pub downloads: Option<LibraryDownloads>,
    #[serde(default)]
    pub rules: Vec<OsRule>,
    pub natives: Option<HashMap<String, String>>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct LibraryDownloads {
    pub artifact: Option<ArtifactRef>,
    pub classifiers: Option<HashMap<String, ArtifactRef>>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct OsRule {
    pub action: String,
    pub os: Option<OsMatcher>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct OsMatcher {
    pub name: Option<String>,
    pub arch: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct AssetIndexRef {
    pub id: String,
    pub sha1: String,
    pub url: String,
    #[serde(rename = "totalSize")]
    pub total_size: u64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct VersionArguments {
    #[serde(default)]
    pub game: Vec<serde_json::Value>,
    #[serde(default)]
    pub jvm: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AssetIndexFile {
    pub objects: HashMap<String, AssetObject>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AssetObject {
    pub hash: String,
    pub size: u64,
}

#[derive(Debug, Deserialize)]
struct FabricLoaderEntry {
    loader: FabricLoaderVersion,
}

#[derive(Debug, Deserialize)]
struct FabricLoaderVersion {
    version: String,
}

#[derive(Debug, Deserialize)]
struct MavenMetadataVersions {
    versions: Vec<String>,
}

impl VersionManifest {
    pub fn filter_versions(&self, include_snapshots: bool) -> Vec<VersionSummary> {
        self.versions
            .iter()
            .filter(|v| {
                if include_snapshots {
                    v.version_type == "release" || v.version_type == "snapshot"
                } else {
                    v.version_type == "release"
                }
            })
            .cloned()
            .collect()
    }
}

impl VersionMeta {
    pub fn java_major(&self) -> u8 {
        self.java_version
            .as_ref()
            .map(|j| j.major_version)
            .unwrap_or_else(|| infer_java_major(&self.id))
    }

    /// Child (modloader) ve parent (vanilla) manifestlerini tekilleştirerek birleştirir.
    pub fn merge_with_parent(parent: VersionMeta, child: VersionMeta) -> VersionMeta {
        let mut seen: HashMap<String, LibraryEntry> = HashMap::new();
        for lib in parent.libraries.into_iter().chain(child.libraries.into_iter()) {
            let key = library_dedup_key(&lib.name);
            seen.insert(key, lib);
        }

        let merged_args = match (parent.arguments, child.arguments) {
            (Some(mut pa), Some(ca)) => {
                pa.game.extend(ca.game);
                pa.jvm.extend(ca.jvm);
                Some(pa)
            }
            (Some(pa), None) => Some(pa),
            (None, Some(ca)) => Some(ca),
            (None, None) => None,
        };

        VersionMeta {
            id: child.id,
            inherits_from: None,
            main_class: if child.main_class.is_empty() {
                parent.main_class
            } else {
                child.main_class
            },
            java_version: child.java_version.or(parent.java_version),
            downloads: child.downloads.or(parent.downloads),
            libraries: seen.into_values().collect(),
            asset_index: child.asset_index.or(parent.asset_index),
            arguments: merged_args,
            minecraft_arguments: child.minecraft_arguments.or(parent.minecraft_arguments),
        }
    }
}

pub fn infer_java_major(mc_version: &str) -> u8 {
    if mc_version.starts_with("26.3")
        || mc_version.starts_with("26.4")
        || mc_version.starts_with("26w")
    {
        25
    } else if mc_version.starts_with("26.") || mc_version.starts_with("1.21") || mc_version.starts_with("1.20.5") || mc_version.starts_with("1.20.6") {
        21
    } else if mc_version.starts_with("1.20") || mc_version.starts_with("1.19") || mc_version.starts_with("1.18") {
        17
    } else if mc_version.starts_with("1.17") {
        16
    } else {
        8
    }
}

/// Maven koordinatından group:artifact[:classifier] anahtarını çıkararak kütüphane sürüm çakışmalarını önler.
pub fn library_dedup_key(coord: &str) -> String {
    let parts: Vec<&str> = coord.split(':').collect();
    if parts.len() >= 4 {
        format!("{}:{}:{}", parts[0], parts[1], parts[3])
    } else if parts.len() >= 2 {
        format!("{}:{}", parts[0], parts[1])
    } else {
        coord.to_string()
    }
}

/// Maven koordinatını bağıl dosya yoluna (path/to/artifact-ver.jar) çevirir.
pub fn maven_coord_to_path(coord: &str) -> Option<String> {
    let parts: Vec<&str> = coord.split(':').collect();
    if parts.len() < 3 {
        return None;
    }
    let group_path = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    if parts.len() >= 4 {
        let classifier = parts[3].split('@').next().unwrap_or(parts[3]);
        Some(format!("{group_path}/{artifact}/{version}/{artifact}-{version}-{classifier}.jar"))
    } else {
        Some(format!("{group_path}/{artifact}/{version}/{artifact}-{version}.jar"))
    }
}

/// İşletim sistemi ve mimari kurallarına (OsRule) göre kütüphanenin gerekli olup olmadığını kontrol eder.
pub fn rules_allow_current_os(rules: &[OsRule]) -> bool {
    if rules.is_empty() {
        return true;
    }

    let current_os = if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    };

    let current_arch = if cfg!(target_arch = "x86_64") {
        "x86_64"
    } else if cfg!(target_arch = "aarch64") {
        "arm64"
    } else {
        "x86"
    };

    let mut allowed = false;
    for rule in rules {
        let matches = match &rule.os {
            None => true,
            Some(matcher) => {
                let os_ok = matcher
                    .name
                    .as_deref()
                    .map(|n| n.eq_ignore_ascii_case(current_os))
                    .unwrap_or(true);
                let arch_ok = matcher
                    .arch
                    .as_deref()
                    .map(|a| {
                        a.eq_ignore_ascii_case(current_arch)
                            || (a == "x64" && current_arch == "x86_64")
                    })
                    .unwrap_or(true);
                os_ok && arch_ok
            }
        };

        if matches {
            allowed = rule.action == "allow";
        }
    }
    allowed
}

pub fn current_native_classifier_key() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

pub struct ManifestService {
    http: Client,
    cache_dir: PathBuf,
}

impl ManifestService {
    pub fn new(http: Client, cache_dir: PathBuf) -> Self {
        Self { http, cache_dir }
    }

    pub async fn fetch_remote_manifest(&self) -> Result<VersionManifest> {
        let cache_file = self.cache_dir.join("version_manifest_v2.json");
        tokio::fs::create_dir_all(&self.cache_dir).await?;

        match self.http.get(MOJANG_MANIFEST_V2).send().await {
            Ok(resp) if resp.status().is_success() => {
                let bytes = resp.bytes().await?;
                tokio::fs::write(&cache_file, &bytes).await?;
                Ok(serde_json::from_slice(&bytes)?)
            }
            _ if cache_file.exists() => {
                let cached = tokio::fs::read(&cache_file).await?;
                Ok(serde_json::from_slice(&cached)?)
            }
            Err(err) => Err(err.into()),
            Ok(resp) => Err(resp.error_for_status().unwrap_err().into()),
        }
    }

    pub async fn fetch_vanilla_meta(&self, version_id: &str) -> Result<VersionMeta> {
        let cache_file = self.cache_dir.join(format!("vanilla-{version_id}.json"));
        let manifest = self.fetch_remote_manifest().await?;

        let summary = manifest
            .versions
            .iter()
            .find(|v| v.id == version_id)
            .ok_or_else(|| LauncherError::UnsupportedVersion(version_id.to_string()))?;

        match self.http.get(&summary.url).send().await {
            Ok(resp) if resp.status().is_success() => {
                let bytes = resp.bytes().await?;
                tokio::fs::write(&cache_file, &bytes).await?;
                Ok(serde_json::from_slice(&bytes)?)
            }
            _ if cache_file.exists() => {
                let cached = tokio::fs::read(&cache_file).await?;
                Ok(serde_json::from_slice(&cached)?)
            }
            Err(e) => Err(e.into()),
            Ok(r) => Err(r.error_for_status().unwrap_err().into()),
        }
    }

    /// Vanilla + seçili modloader (fabric / quilt / neoforge / forge) meta verisini birleştirir.
    pub async fn resolve_merged_meta(
        &self,
        mc_version: &str,
        loader: &str,
        loader_version: Option<&str>,
    ) -> Result<VersionMeta> {
        let vanilla = self.fetch_vanilla_meta(mc_version).await?;

        let child_opt = match loader {
            "fabric" => {
                let lv = match loader_version.filter(|s| !s.is_empty() && *s != "latest") {
                    Some(v) => v.to_string(),
                    None => self.fetch_latest_fabric_loader(mc_version).await?,
                };
                let url = format!(
                    "https://meta.fabricmc.net/v2/versions/loader/{mc_version}/{lv}/profile/json"
                );
                let child: VersionMeta = self
                    .http
                    .get(url)
                    .send()
                    .await?
                    .error_for_status()?
                    .json()
                    .await?;
                Some(child)
            }
            "quilt" => {
                let lv = match loader_version.filter(|s| !s.is_empty() && *s != "latest") {
                    Some(v) => v.to_string(),
                    None => self.fetch_latest_quilt_loader(mc_version).await?,
                };
                let url = format!(
                    "https://meta.quiltmc.org/v3/versions/loader/{mc_version}/{lv}/profile/json"
                );
                let child: VersionMeta = self
                    .http
                    .get(url)
                    .send()
                    .await?
                    .error_for_status()?
                    .json()
                    .await?;
                Some(child)
            }
            "neoforge" => {
                let lv = match loader_version.filter(|s| !s.is_empty() && *s != "latest") {
                    Some(v) => v.to_string(),
                    None => self.fetch_latest_neoforge_loader(mc_version).await?,
                };
                let url = format!(
                    "https://maven.neoforged.net/releases/net/neoforged/neoforge/{lv}/neoforge-{lv}-version.json"
                );
                let resp = self.http.get(&url).send().await?;
                if resp.status().is_success() {
                    Some(resp.json::<VersionMeta>().await?)
                } else {
                    return Err(LauncherError::UnsupportedVersion(format!(
                        "NeoForge {lv} ({mc_version}) profil JSON dosyası bulunamadı. Installer profili gerektirir."
                    )));
                }
            }
            "forge" => {
                return Err(LauncherError::UnsupportedVersion(format!(
                    "Forge ({mc_version}) otomatik kurulumu için hazır installer profili gerekir; Fabric, Quilt veya NeoForge önerilir."
                )));
            }
            _ => None,
        };

        Ok(match child_opt {
            Some(child) => VersionMeta::merge_with_parent(vanilla, child),
            None => vanilla,
        })
    }

    async fn fetch_latest_fabric_loader(&self, mc_version: &str) -> Result<String> {
        let url = format!("https://meta.fabricmc.net/v2/versions/loader/{mc_version}");
        let entries: Vec<FabricLoaderEntry> = self
            .http
            .get(url)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        entries
            .into_iter()
            .next()
            .map(|e| e.loader.version)
            .ok_or_else(|| LauncherError::UnsupportedVersion(format!("Fabric: {mc_version}")))
    }

    async fn fetch_latest_quilt_loader(&self, mc_version: &str) -> Result<String> {
        let url = format!("https://meta.quiltmc.org/v3/versions/loader/{mc_version}");
        let entries: Vec<FabricLoaderEntry> = self
            .http
            .get(url)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        entries
            .into_iter()
            .next()
            .map(|e| e.loader.version)
            .ok_or_else(|| LauncherError::UnsupportedVersion(format!("Quilt: {mc_version}")))
    }

    async fn fetch_latest_neoforge_loader(&self, mc_version: &str) -> Result<String> {
        let url = "https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge";
        let data: MavenMetadataVersions = self
            .http
            .get(url)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        // 1.21.4 -> "21.4." öneki; 26.4.1 -> "26.4." öneki
        let prefix = mc_version.strip_prefix("1.").unwrap_or(mc_version);
        let major_minor = prefix.split('.').take(2).collect::<Vec<_>>().join(".");
        data.versions
            .into_iter()
            .rev()
            .find(|v| v.starts_with(&format!("{major_minor}.")))
            .ok_or_else(|| LauncherError::UnsupportedVersion(format!("NeoForge: {mc_version}")))
    }
}
`,
  },
  {
    path: 'src-tauri/src/core/downloader.rs',
    language: 'rust',
    group: 'Çekirdek (core)',
    summary: 'Sınırlı eşzamanlılıklı Tokio indirici, SHA-1/SHA-256/SHA-512 doğrulama, yeniden deneme ve natives ZIP çıkartma.',
    content: `use crate::error::{LauncherError, Result};
use futures_util::StreamExt;
use reqwest::Client;
use sha1::Sha1;
use sha2::{Digest, Sha256, Sha512};
use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tokio::io::AsyncWriteExt;
use tokio::sync::Semaphore;

#[derive(Debug, Clone, Copy)]
pub enum HashAlgo {
    Sha1,
    Sha256,
    Sha512,
}

#[derive(Debug, Clone)]
pub struct DownloadTask {
    pub url: String,
    pub destination: PathBuf,
    pub expected_hash: Option<String>,
    pub algo: HashAlgo,
}

pub async fn download_batch<F>(
    http: Client,
    tasks: Vec<DownloadTask>,
    max_concurrent: usize,
    on_progress: F,
) -> Result<()>
where
    F: Fn(usize, usize) + Send + Sync + 'static,
{
    let total = tasks.len();
    if total == 0 {
        return Ok(());
    }

    let semaphore = Arc::new(Semaphore::new(max_concurrent.max(1)));
    let completed = Arc::new(AtomicUsize::new(0));
    let callback = Arc::new(on_progress);
    let mut handles = Vec::with_capacity(total);

    for task in tasks {
        let http = http.clone();
        let permit = semaphore
            .clone()
            .acquire_owned()
            .await
            .map_err(|e| LauncherError::Process(format!("Semafor hatası: {e}")))?;
        let completed = completed.clone();
        let callback = callback.clone();

        handles.push(tokio::spawn(async move {
            let _permit = permit;
            download_with_retry(&http, &task, 3).await?;
            let done = completed.fetch_add(1, Ordering::Relaxed) + 1;
            callback(done, total);
            Ok::<(), LauncherError>(())
        }));
    }

    for handle in handles {
        handle
            .await
            .map_err(|e| LauncherError::Process(format!("İndirme görevi hatası: {e}")))??;
    }

    Ok(())
}

pub async fn download_with_retry(http: &Client, task: &DownloadTask, max_attempts: u8) -> Result<()> {
    let mut last_err = None;
    for attempt in 1..=max_attempts {
        match download_verified_file(http, task).await {
            Ok(()) => return Ok(()),
            Err(err) => {
                last_err = Some(err);
                if attempt < max_attempts {
                    tokio::time::sleep(Duration::from_millis(350 * u64::from(attempt))).await;
                }
            }
        }
    }
    Err(last_err.unwrap_or_else(|| LauncherError::Process("Bilinmeyen indirme hatası".into())))
}

pub async fn download_verified_file(http: &Client, task: &DownloadTask) -> Result<()> {
    if task.destination.exists() {
        if let Some(expected) = &task.expected_hash {
            if let Ok(actual) = compute_file_hash(&task.destination, task.algo).await {
                if actual.eq_ignore_ascii_case(expected) {
                    return Ok(());
                }
            }
        } else {
            return Ok(());
        }
    }

    if let Some(parent) = task.destination.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    let temp_path = task.destination.with_extension("kuzgun.part");
    let mut stream = http
        .get(&task.url)
        .send()
        .await?
        .error_for_status()?
        .bytes_stream();

    let mut file = tokio::fs::File::create(&temp_path).await?;
    let mut sha1_h = Sha1::new();
    let mut sha256_h = Sha256::new();
    let mut sha512_h = Sha512::new();

    while let Some(chunk) = stream.next().await {
        let data = chunk?;
        match task.algo {
            HashAlgo::Sha1 => sha1_h.update(&data),
            HashAlgo::Sha256 => sha256_h.update(&data),
            HashAlgo::Sha512 => sha512_h.update(&data),
        }
        file.write_all(&data).await?;
    }
    file.flush().await?;
    drop(file);

    if let Some(expected) = &task.expected_hash {
        let actual = match task.algo {
            HashAlgo::Sha1 => hex::encode(sha1_h.finalize()),
            HashAlgo::Sha256 => hex::encode(sha256_h.finalize()),
            HashAlgo::Sha512 => hex::encode(sha512_h.finalize()),
        };
        if !actual.eq_ignore_ascii_case(expected) {
            let _ = tokio::fs::remove_file(&temp_path).await;
            return Err(LauncherError::ChecksumMismatch {
                file: task.destination.display().to_string(),
                expected: expected.clone(),
                actual,
            });
        }
    }

    tokio::fs::rename(&temp_path, &task.destination).await?;
    Ok(())
}

pub async fn compute_file_hash(path: &Path, algo: HashAlgo) -> Result<String> {
    let path_owned = path.to_path_buf();
    tokio::task::spawn_blocking(move || {
        let mut f = File::open(path_owned)?;
        match algo {
            HashAlgo::Sha1 => {
                let mut h = Sha1::new();
                io::copy(&mut f, &mut h)?;
                Ok(hex::encode(h.finalize()))
            }
            HashAlgo::Sha256 => {
                let mut h = Sha256::new();
                io::copy(&mut f, &mut h)?;
                Ok(hex::encode(h.finalize()))
            }
            HashAlgo::Sha512 => {
                let mut h = Sha512::new();
                io::copy(&mut f, &mut h)?;
                Ok(hex::encode(h.finalize()))
            }
        }
    })
    .await
    .map_err(|e| LauncherError::Process(format!("Özet hesaplama hatası: {e}")))?
}

/// Native DLL/SO/DYLIB dosyalarını ZIP/JAR arşivinden profil natives dizinine güvenli şekilde çıkarır.
pub fn extract_natives_archive(archive_path: &Path, target_dir: &Path) -> Result<()> {
    let file = File::open(archive_path)?;
    let mut zip = zip::ZipArchive::new(file)
        .map_err(|e| LauncherError::Process(format!("Native arşiv açılamadı: {e}")))?;

    std::fs::create_dir_all(target_dir)?;

    for i in 0..zip.len() {
        let mut entry = zip
            .by_index(i)
            .map_err(|e| LauncherError::Process(format!("ZIP girdi hatası: {e}")))?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().to_string();
        if name.starts_with("META-INF/") {
            continue;
        }
        let safe_name = Path::new(&name)
            .file_name()
            .ok_or_else(|| LauncherError::Process("Geçersiz native dosya adı".into()))?;
        let out_path = target_dir.join(safe_name);
        let mut outfile = File::create(&out_path)?;
        io::copy(&mut entry, &mut outfile)?;
    }

    Ok(())
}
`,
  },
  {
    path: 'src-tauri/src/core/java.rs',
    language: 'rust',
    group: 'Çekirdek (core)',
    summary: 'Gerçek java -version denetimi ve eksik Java 8/17/21/25 sürümünü Adoptium üzerinden otomatik indirme.',
    content: `use crate::core::downloader::{download_verified_file, DownloadTask, HashAlgo};
use crate::error::{LauncherError, Result};
use reqwest::Client;
use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Önce launcher önbelleğinde, sonra JAVA_HOME ve PATH üzerinde istenen ana Java sürümünü arar.
pub fn find_installed_java(required_major: u8, runtimes_dir: &Path) -> Option<PathBuf> {
    let bin_name = if cfg!(windows) { "javaw.exe" } else { "java" };
    let cli_name = if cfg!(windows) { "java.exe" } else { "java" };

    // 1. Önbellekteki yönetilen runtime
    let cached_dir = runtimes_dir.join(format!("java-{required_major}"));
    if cached_dir.exists() {
        if let Some(found) = find_java_bin_in_tree(&cached_dir, bin_name, cli_name) {
            if matches_major(&found.1, required_major) {
                return Some(found.0);
            }
        }
    }

    // 2. Ortam değişkeni
    if let Ok(java_home) = std::env::var("JAVA_HOME") {
        let cli = Path::new(&java_home).join("bin").join(cli_name);
        let bin = Path::new(&java_home).join("bin").join(bin_name);
        if cli.exists() && matches_major(&cli, required_major) {
            return Some(if bin.exists() { bin } else { cli });
        }
    }

    // 3. PATH
    let path_cli = PathBuf::from(cli_name);
    if matches_major(&path_cli, required_major) {
        return Some(PathBuf::from(bin_name));
    }

    None
}

/// Sistemde uygun Java yoksa Adoptium API üzerinden indirip önbelleğe çıkartır.
pub async fn ensure_java_runtime(
    http: &Client,
    required_major: u8,
    runtimes_dir: &Path,
) -> Result<PathBuf> {
    if let Some(existing) = find_installed_java(required_major, runtimes_dir) {
        return Ok(existing);
    }

    let os = if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "mac"
    } else {
        "linux"
    };
    let arch = if cfg!(target_arch = "aarch64") {
        "aarch64"
    } else {
        "x64"
    };

    let url = format!(
        "https://api.adoptium.net/v3/binary/latest/{required_major}/ga/{os}/{arch}/jre/hotspot/normal/eclipse"
    );
    let archive_path = runtimes_dir.join(format!("adoptium-jre-{required_major}.zip"));
    let extract_dir = runtimes_dir.join(format!("java-{required_major}"));

    tokio::fs::create_dir_all(runtimes_dir).await?;
    download_verified_file(
        http,
        &DownloadTask {
            url,
            destination: archive_path.clone(),
            expected_hash: None,
            algo: HashAlgo::Sha256,
        },
    )
    .await?;

    let arch_clone = archive_path.clone();
    let ext_clone = extract_dir.clone();
    tokio::task::spawn_blocking(move || extract_zip_preserving_dirs(&arch_clone, &ext_clone))
        .await
        .map_err(|e| LauncherError::Process(format!("Java çıkartma görevi hatası: {e}")))??;

    let _ = tokio::fs::remove_file(&archive_path).await;

    find_installed_java(required_major, runtimes_dir)
        .ok_or(LauncherError::JavaNotFound(required_major))
}

fn matches_major(java_cli: &Path, required_major: u8) -> bool {
    let Ok(output) = Command::new(java_cli).arg("-version").output() else {
        return false;
    };
    let text = format!(
        "{}\\n{}",
        String::from_utf8_lossy(&output.stderr),
        String::from_utf8_lossy(&output.stdout)
    );
    parse_java_major(&text).map(|v| v == required_major || (required_major >= 21 && v >= required_major)).unwrap_or(false)
}

pub fn parse_java_major(version_output: &str) -> Option<u8> {
    let first_quote = version_output.find('"')? + 1;
    let rest = &version_output[first_quote..];
    let end_quote = rest.find('"')?;
    let ver = &rest[..end_quote];
    let parts: Vec<&str> = ver.split('.').collect();
    if parts.first()? == &"1" {
        parts.get(1)?.parse::<u8>().ok()
    } else {
        parts.first()?.parse::<u8>().ok()
    }
}

fn find_java_bin_in_tree(dir: &Path, bin_name: &str, cli_name: &str) -> Option<(PathBuf, PathBuf)> {
    let entries = std::fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            let cli = p.join("bin").join(cli_name);
            let bin = p.join("bin").join(bin_name);
            if cli.exists() {
                return Some((if bin.exists() { bin } else { cli.clone() }, cli));
            }
            if let Some(nested) = find_java_bin_in_tree(&p, bin_name, cli_name) {
                return Some(nested);
            }
        }
    }
    None
}

fn extract_zip_preserving_dirs(archive: &Path, dest: &Path) -> Result<()> {
    let file = File::open(archive)?;
    let mut zip = zip::ZipArchive::new(file)
        .map_err(|e| LauncherError::Process(format!("Java ZIP açılamadı: {e}")))?;
    std::fs::create_dir_all(dest)?;

    for i in 0..zip.len() {
        let mut entry = zip
            .by_index(i)
            .map_err(|e| LauncherError::Process(format!("Java ZIP girdi hatası: {e}")))?;
        let Some(rel_path) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let out = dest.join(rel_path);
        if entry.is_dir() {
            std::fs::create_dir_all(&out)?;
        } else {
            if let Some(parent) = out.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut outfile = File::create(&out)?;
            io::copy(&mut entry, &mut outfile)?;
        }
    }
    Ok(())
}
`,
  },
  {
    path: 'src-tauri/src/core/jvm.rs',
    language: 'rust',
    group: 'Çekirdek (core)',
    summary: 'Tam JVM argüman üreticisi, classpath kurucu ve stdout/stderr akışlı süreç yöneticisi.',
    content: `use crate::error::{LauncherError, Result};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

#[derive(Clone, Default)]
pub struct ProcessManager {
    active: Arc<Mutex<HashMap<String, Child>>>,
}

impl ProcessManager {
    pub async fn spawn_game(
        &self,
        app: AppHandle,
        profile_id: String,
        java_bin: PathBuf,
        game_dir: PathBuf,
        args: Vec<String>,
    ) -> Result<()> {
        // Aynı profil zaten çalışıyorsa eski süreci uyar
        if self.active.lock().await.contains_key(&profile_id) {
            return Err(LauncherError::Process("Bu profil zaten çalışıyor.".into()));
        }

        let mut cmd = Command::new(&java_bin);
        cmd.args(&args)
            .current_dir(&game_dir)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(windows)]
        {
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| LauncherError::Process(format!("Java başlatılamadı: {e}")))?;

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        self.active.lock().await.insert(profile_id.clone(), child);
        let _ = app.emit("game-state", serde_json::json!({ "profileId": &profile_id, "state": "running" }));

        if let Some(out) = stdout {
            let app_c = app.clone();
            let pid = profile_id.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::new(out).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_c.emit("game-log", serde_json::json!({ "profileId": &pid, "level": "info", "line": line }));
                }
            });
        }

        if let Some(err) = stderr {
            let app_c = app.clone();
            let pid = profile_id.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::new(err).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_c.emit("game-log", serde_json::json!({ "profileId": &pid, "level": "warn", "line": line }));
                }
            });
        }

        let map_ref = self.active.clone();
        let app_exit = app.clone();
        let pid_exit = profile_id.clone();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(std::time::Duration::from_millis(600)).await;
                let mut guard = map_ref.lock().await;
                match guard.get_mut(&pid_exit) {
                    Some(child) => match child.try_wait() {
                        Ok(Some(status)) => {
                            guard.remove(&pid_exit);
                            let _ = app_exit.emit(
                                "game-state",
                                serde_json::json!({
                                    "profileId": &pid_exit,
                                    "state": "stopped",
                                    "exitCode": status.code()
                                }),
                            );
                            break;
                        }
                        Ok(None) => continue,
                        Err(_) => {
                            guard.remove(&pid_exit);
                            let _ = app_exit.emit(
                                "game-state",
                                serde_json::json!({ "profileId": &pid_exit, "state": "stopped" }),
                            );
                            break;
                        }
                    },
                    None => break,
                }
            }
        });

        Ok(())
    }

    pub async fn stop_game(&self, profile_id: &str) -> Result<bool> {
        let mut guard = self.active.lock().await;
        if let Some(mut child) = guard.remove(profile_id) {
            let _ = child.kill().await;
            return Ok(true);
        }
        Ok(false)
    }
}

pub fn build_gc_flags(min_ram_mb: u32, max_ram_mb: u32, preset: &str) -> Vec<String> {
    let mut flags = vec![
        format!("-Xms{}M", min_ram_mb.min(max_ram_mb)),
        format!("-Xmx{}M", max_ram_mb),
        "-Dlog4j2.formatMsgNoLookups=true".to_string(),
        "-Dsun.stdout.encoding=UTF-8".to_string(),
    ];

    match preset {
        "zgc" => flags.extend([
            "-XX:+UseZGC".into(),
            "-XX:+ZGenerational".into(),
            "-XX:+UnlockExperimentalVMOptions".into(),
        ]),
        "aikar" => flags.extend([
            "-XX:+UseG1GC".into(),
            "-XX:+ParallelRefProcEnabled".into(),
            "-XX:MaxGCPauseMillis=200".into(),
            "-XX:+UnlockExperimentalVMOptions".into(),
            "-XX:+DisableExplicitGC".into(),
            "-XX:G1NewSizePercent=30".into(),
            "-XX:G1MaxNewSizePercent=40".into(),
        ]),
        "shenandoah" => flags.extend([
            "-XX:+UseShenandoahGC".into(),
            "-XX:ShenandoahGCHeuristics=adaptive".into(),
        ]),
        _ => {}
    }

    flags
}

pub fn join_classpath(paths: &[PathBuf], client_jar: &Path) -> String {
    let sep = if cfg!(windows) { ";" } else { ":" };
    let mut all: Vec<String> = paths
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect();
    all.push(client_jar.to_string_lossy().to_string());
    all.join(sep)
}
`,
  },
];
