use crate::error::{LauncherError, Result};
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

        // 12 saatlik taze önbellek varsa ağ beklemeden hemen dön
        if let Ok(meta) = std::fs::metadata(&cache_file) {
            if let Ok(modified) = meta.modified() {
                if let Ok(age) = modified.elapsed() {
                    if age.as_secs() < 60 * 60 * 12 {
                        if let Ok(cached) = tokio::fs::read(&cache_file).await {
                            if let Ok(parsed) = serde_json::from_slice::<VersionManifest>(&cached) {
                                return Ok(parsed);
                            }
                        }
                    }
                }
            }
        }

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
        tokio::fs::create_dir_all(&self.cache_dir).await?;

        // Sürüm meta verisi değişmez — önbellekte varsa anında dön
        if cache_file.exists() {
            if let Ok(cached) = tokio::fs::read(&cache_file).await {
                if let Ok(parsed) = serde_json::from_slice::<VersionMeta>(&cached) {
                    return Ok(parsed);
                }
            }
        }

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

    /// Vanilla + seçili modloader (fabric / quilt / neoforge / forge) meta verisini önbellekli birleştirir.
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
                let cache_file = self.cache_dir.join(format!("fabric-{mc_version}-{lv}.json"));
                let cached = tokio::fs::read(&cache_file)
                    .await
                    .ok()
                    .and_then(|b| serde_json::from_slice::<VersionMeta>(&b).ok());
                if let Some(parsed) = cached {
                    Some(parsed)
                } else {
                    let url = format!(
                        "https://meta.fabricmc.net/v2/versions/loader/{mc_version}/{lv}/profile/json"
                    );
                    let bytes = self
                        .http
                        .get(url)
                        .send()
                        .await?
                        .error_for_status()?
                        .bytes()
                        .await?;
                    let _ = tokio::fs::write(&cache_file, &bytes).await;
                    Some(serde_json::from_slice::<VersionMeta>(&bytes)?)
                }
            }
            "quilt" => {
                let lv = match loader_version.filter(|s| !s.is_empty() && *s != "latest") {
                    Some(v) => v.to_string(),
                    None => self.fetch_latest_quilt_loader(mc_version).await?,
                };
                let cache_file = self.cache_dir.join(format!("quilt-{mc_version}-{lv}.json"));
                let cached = tokio::fs::read(&cache_file)
                    .await
                    .ok()
                    .and_then(|b| serde_json::from_slice::<VersionMeta>(&b).ok());
                if let Some(parsed) = cached {
                    Some(parsed)
                } else {
                    let url = format!(
                        "https://meta.quiltmc.org/v3/versions/loader/{mc_version}/{lv}/profile/json"
                    );
                    let bytes = self
                        .http
                        .get(url)
                        .send()
                        .await?
                        .error_for_status()?
                        .bytes()
                        .await?;
                    let _ = tokio::fs::write(&cache_file, &bytes).await;
                    Some(serde_json::from_slice::<VersionMeta>(&bytes)?)
                }
            }
            "neoforge" => {
                let lv = match loader_version.filter(|s| !s.is_empty() && *s != "latest") {
                    Some(v) => v.to_string(),
                    None => self.fetch_latest_neoforge_loader(mc_version).await?,
                };
                let cache_file = self.cache_dir.join(format!("neoforge-{mc_version}-{lv}.json"));
                let cached = tokio::fs::read(&cache_file)
                    .await
                    .ok()
                    .and_then(|b| serde_json::from_slice::<VersionMeta>(&b).ok());
                if let Some(parsed) = cached {
                    Some(parsed)
                } else {
                    let url = format!(
                        "https://maven.neoforged.net/releases/net/neoforged/neoforge/{lv}/neoforge-{lv}-version.json"
                    );
                    let resp = self.http.get(&url).send().await?;
                    if resp.status().is_success() {
                        let bytes = resp.bytes().await?;
                        let _ = tokio::fs::write(&cache_file, &bytes).await;
                        Some(serde_json::from_slice::<VersionMeta>(&bytes)?)
                    } else {
                        return Err(LauncherError::UnsupportedVersion(format!(
                            "NeoForge {lv} ({mc_version}) profil JSON dosyası bulunamadı. Installer profili gerektirir."
                        )));
                    }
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

    pub async fn fetch_loader_versions(
        &self,
        mc_version: &str,
        loader: &str,
    ) -> Result<Vec<String>> {
        match loader {
            "fabric" => {
                let url = format!("https://meta.fabricmc.net/v2/versions/loader/{mc_version}");
                let entries: Vec<FabricLoaderEntry> = self
                    .http
                    .get(url)
                    .send()
                    .await?
                    .error_for_status()?
                    .json()
                    .await?;
                Ok(entries.into_iter().take(25).map(|e| e.loader.version).collect())
            }
            "quilt" => {
                let url = format!("https://meta.quiltmc.org/v3/versions/loader/{mc_version}");
                let entries: Vec<FabricLoaderEntry> = self
                    .http
                    .get(url)
                    .send()
                    .await?
                    .error_for_status()?
                    .json()
                    .await?;
                Ok(entries.into_iter().take(25).map(|e| e.loader.version).collect())
            }
            "neoforge" => {
                let url =
                    "https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge";
                let data: MavenMetadataVersions = self
                    .http
                    .get(url)
                    .send()
                    .await?
                    .error_for_status()?
                    .json()
                    .await?;
                let prefix = mc_version.strip_prefix("1.").unwrap_or(mc_version);
                let major_minor = prefix.split('.').take(2).collect::<Vec<_>>().join(".");
                Ok(data
                    .versions
                    .into_iter()
                    .rev()
                    .filter(|v| v.starts_with(&format!("{major_minor}.")))
                    .take(25)
                    .collect())
            }
            _ => Ok(Vec::new()),
        }
    }
}
