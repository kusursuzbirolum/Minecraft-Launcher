use crate::core::downloader::{download_verified_file_fast, DownloadTask, HashAlgo};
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
pub async fn ensure_java_runtime<F>(
    http: &Client,
    required_major: u8,
    runtimes_dir: &Path,
    on_status: F,
) -> Result<PathBuf>
where
    F: Fn(&str) + Send + Sync,
{
    let rd = runtimes_dir.to_path_buf();
    let existing = tokio::task::spawn_blocking(move || find_installed_java(required_major, &rd))
        .await
        .map_err(|e| LauncherError::Process(format!("Java arama hatası: {e}")))?;

    if let Some(path) = existing {
        return Ok(path);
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

    on_status(&format!("Java {required_major} indiriliyor (Adoptium)..."));
    let url = format!(
        "https://api.adoptium.net/v3/binary/latest/{required_major}/ga/{os}/{arch}/jre/hotspot/normal/eclipse"
    );
    let archive_path = runtimes_dir.join(format!("adoptium-jre-{required_major}.zip"));
    let extract_dir = runtimes_dir.join(format!("java-{required_major}"));

    tokio::fs::create_dir_all(runtimes_dir).await?;
    download_verified_file_fast(
        http,
        &DownloadTask {
            url,
            destination: archive_path.clone(),
            expected_hash: None,
            algo: HashAlgo::Sha256,
        },
    )
    .await?;

    on_status(&format!("Java {required_major} çıkartılıyor..."));
    let arch_clone = archive_path.clone();
    let ext_clone = extract_dir.clone();
    tokio::task::spawn_blocking(move || extract_zip_preserving_dirs(&arch_clone, &ext_clone))
        .await
        .map_err(|e| LauncherError::Process(format!("Java çıkartma görevi hatası: {e}")))??;

    let _ = tokio::fs::remove_file(&archive_path).await;

    let rd2 = runtimes_dir.to_path_buf();
    tokio::task::spawn_blocking(move || find_installed_java(required_major, &rd2))
        .await
        .map_err(|e| LauncherError::Process(format!("Java doğrulama hatası: {e}")))?
        .ok_or(LauncherError::JavaNotFound(required_major))
}

fn matches_major(java_cli: &Path, required_major: u8) -> bool {
    let mut cmd = Command::new(java_cli);
    cmd.arg("-version");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let Ok(output) = cmd.output() else {
        return false;
    };
    let text = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stderr),
        String::from_utf8_lossy(&output.stdout)
    );
    parse_java_major(&text)
        .map(|v| v == required_major || (required_major >= 21 && v >= required_major))
        .unwrap_or(false)
}

pub fn parse_java_major(version_output: &str) -> Option<u8> {
    let first_quote = version_output.find('"')? + 1;
    let rest = &version_output[first_quote..];
    let end_quote = rest.find('"')?;
    let ver = &rest[..end_quote];
    let parts: Vec<&str> = ver
        .split(['.', '-', '+', ' '])
        .filter(|s| !s.is_empty())
        .collect();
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
