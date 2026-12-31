use crate::auth::{save_secret, AccountMeta, AccountSecret, AuthProvider};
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
        has_session: true,
    })
}
