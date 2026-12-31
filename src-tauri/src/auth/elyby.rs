use crate::auth::{save_secret, AccountMeta, AccountSecret, AuthProvider};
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
        has_session: true,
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
