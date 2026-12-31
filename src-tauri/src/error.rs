use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum LauncherError {
    #[error("Ağ isteği başarısız oldu: {0}")]
    Http(#[from] reqwest::Error),

    #[error("Dosya sistemi hatası: {0}")]
    Io(#[from] std::io::Error),

    #[error("JSON ayrıştırma hatası: {0}")]
    Json(#[from] serde_json::Error),

    #[error("Kimlik doğrulama hatası: {0}")]
    Auth(String),

    #[error("Bütünlük doğrulaması başarısız ({file}): beklenen {expected}, bulunan {actual}")]
    ChecksumMismatch {
        file: String,
        expected: String,
        actual: String,
    },

    #[error("Desteklenmeyen sürüm veya yükleyici: {0}")]
    UnsupportedVersion(String),

    #[error("Sistem kasası (keyring) hatası: {0}")]
    Keyring(String),

    #[error("Java çalışma zamanı bulunamadı (gerekli: Java {0})")]
    JavaNotFound(u8),

    #[error("{0}")]
    Process(String),
}

impl Serialize for LauncherError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, LauncherError>;
