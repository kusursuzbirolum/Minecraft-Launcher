use crate::error::{LauncherError, Result};
use futures_util::StreamExt;
use reqwest::Client;
use sha1::Sha1;
use sha2::{Digest, Sha256, Sha512};
use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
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

/// Hızlı ve iptal destekli toplu indirme.
/// `fast_verify = true` iken zaten diskte bulunan ve boş olmayan dosyalar yeniden hash hesaplanmadan atlanır;
/// yeni indirilen tüm dosyalar yine hash doğrulamasından geçer.
pub async fn download_batch_with_cancel<F>(
    http: Client,
    tasks: Vec<DownloadTask>,
    max_concurrent: usize,
    fast_verify: bool,
    cancel: Option<Arc<AtomicBool>>,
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
    let last_reported = Arc::new(AtomicUsize::new(0));
    let report_step = (total / 40).max(1);
    let callback = Arc::new(on_progress);
    let mut handles = Vec::with_capacity(total);

    for task in tasks {
        if cancel.as_ref().is_some_and(|c| c.load(Ordering::Relaxed)) {
            return Err(LauncherError::Process("Başlatma iptal edildi.".into()));
        }

        // Hızlı modda mevcut dosyaları semafor almadan anında atla (çok daha hızlı açılış)
        if fast_verify && file_exists_non_empty(&task.destination) {
            let done = completed.fetch_add(1, Ordering::Relaxed) + 1;
            let prev = last_reported.load(Ordering::Relaxed);
            if done == total || done.saturating_sub(prev) >= report_step {
                last_reported.store(done, Ordering::Relaxed);
                callback(done, total);
            }
            continue;
        }

        let http = http.clone();
        let permit = semaphore
            .clone()
            .acquire_owned()
            .await
            .map_err(|e| LauncherError::Process(format!("Semafor hatası: {e}")))?;
        let completed = completed.clone();
        let last_reported = last_reported.clone();
        let callback = callback.clone();
        let cancel_c = cancel.clone();

        handles.push(tokio::spawn(async move {
            let _permit = permit;
            if cancel_c.as_ref().is_some_and(|c| c.load(Ordering::Relaxed)) {
                return Err(LauncherError::Process("Başlatma iptal edildi.".into()));
            }
            download_with_retry(&http, &task, 3, fast_verify).await?;
            let done = completed.fetch_add(1, Ordering::Relaxed) + 1;
            let prev = last_reported.load(Ordering::Relaxed);
            if done == total || done.saturating_sub(prev) >= report_step {
                last_reported.store(done, Ordering::Relaxed);
                callback(done, total);
            }
            Ok::<(), LauncherError>(())
        }));
    }

    for handle in handles {
        handle
            .await
            .map_err(|e| LauncherError::Process(format!("İndirme görevi hatası: {e}")))??;
    }

    if cancel.as_ref().is_some_and(|c| c.load(Ordering::Relaxed)) {
        return Err(LauncherError::Process("Başlatma iptal edildi.".into()));
    }

    callback(total, total);
    Ok(())
}

fn file_exists_non_empty(path: &Path) -> bool {
    std::fs::metadata(path).map(|m| m.is_file() && m.len() > 0).unwrap_or(false)
}

pub async fn download_with_retry(
    http: &Client,
    task: &DownloadTask,
    max_attempts: u8,
    fast_verify: bool,
) -> Result<()> {
    let mut last_err = None;
    for attempt in 1..=max_attempts {
        match download_verified_file_inner(http, task, fast_verify).await {
            Ok(()) => return Ok(()),
            Err(err) => {
                last_err = Some(err);
                if attempt < max_attempts {
                    tokio::time::sleep(Duration::from_millis(300 * u64::from(attempt))).await;
                }
            }
        }
    }
    Err(last_err.unwrap_or_else(|| LauncherError::Process("Bilinmeyen indirme hatası".into())))
}

pub async fn download_verified_file(http: &Client, task: &DownloadTask) -> Result<()> {
    download_verified_file_inner(http, task, false).await
}

pub async fn download_verified_file_fast(http: &Client, task: &DownloadTask) -> Result<()> {
    download_verified_file_inner(http, task, true).await
}

async fn download_verified_file_inner(
    http: &Client,
    task: &DownloadTask,
    fast_verify: bool,
) -> Result<()> {
    if task.destination.exists() {
        if fast_verify && file_exists_non_empty(&task.destination) {
            return Ok(());
        }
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
