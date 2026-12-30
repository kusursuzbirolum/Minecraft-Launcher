pub mod elyby;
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
