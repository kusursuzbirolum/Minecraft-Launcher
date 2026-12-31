use crate::content::models::{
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
    #[serde(default)]
    icon_url: Option<String>,
    #[serde(default)]
    categories: Vec<String>,
    #[serde(default)]
    date_modified: String,
    #[serde(default)]
    follows: u64,
    #[serde(default)]
    client_side: String,
    #[serde(default)]
    server_side: String,
}

#[derive(Debug, Deserialize)]
struct ProjectMeta {
    id: String,
    title: String,
    project_type: String,
    #[serde(default)]
    icon_url: Option<String>,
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

    #[allow(clippy::too_many_arguments)]
    pub async fn search_filtered(
        &self,
        query: &str,
        mc_version: &str,
        loader: &str,
        kind: &str,
        category: &str,
        sort: &str,
        offset: usize,
        limit: usize,
    ) -> Result<Vec<ContentSearchHit>> {
        let mut facets = vec![format!("[\"versions:{mc_version}\"]")];
        if kind != "all" && !kind.is_empty() {
            let api_kind = if kind == "shaderpack" { "shader" } else { kind };
            facets.push(format!("[\"project_type:{api_kind}\"]"));
        }
        if kind == "mod" && loader != "vanilla" && !loader.is_empty() {
            facets.push(format!("[\"categories:{loader}\"]"));
        }
        if !category.is_empty() && category != "all" {
            facets.push(format!("[\"categories:{category}\"]"));
        }

        let index = match sort {
            "downloads" => "downloads",
            "updated" => "updated",
            "newest" => "newest",
            "follows" => "follows",
            _ => "relevance",
        };

        let facet_param = format!("[{}]", facets.join(","));
        let res: SearchResponse = self
            .http
            .get(format!("{MODRINTH_API}/search"))
            .query(&[
                ("query", query),
                ("facets", &facet_param),
                ("index", index),
                ("offset", &offset.to_string()),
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
                icon_url: h.icon_url,
                categories: h.categories,
                date_modified: h.date_modified,
                followers: h.follows,
                client_side: h.client_side,
                server_side: h.server_side,
            })
            .collect())
    }

    pub async fn search(
        &self,
        query: &str,
        mc_version: &str,
        loader: &str,
        kind: &str,
        limit: usize,
    ) -> Result<Vec<ContentSearchHit>> {
        self.search_filtered(query, mc_version, loader, kind, "all", "relevance", 0, limit)
            .await
    }

    /// Proje + zorunlu bağımlılıklarını SHA-512 doğrulayarak profile kurar ve barium.lock.json günceller.
    pub async fn install_project(
        &self,
        project_id_or_slug: &str,
        game_dir: &Path,
        mc_version: &str,
        loader: &str,
    ) -> Result<ProfileContentLock> {
        let lock_path = game_dir.join("barium.lock.json");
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
                    icon_url: project.icon_url,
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
        let lock_path = game_dir.join("barium.lock.json");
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
        let lock_path = game_dir.join("barium.lock.json");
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
