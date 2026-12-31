use crate::error::{LauncherError, Result};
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

    let temp_path = task.destination.with_extension("barium.part");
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
