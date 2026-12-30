use crate::content::models::ContentSearchHit;
use crate::error::{LauncherError, Result};
use reqwest::Client;

/// CurseForge API anahtarı güvenlik nedeniyle masaüstü .exe içine gömülmez.
/// İstenirse KUZGUN_CF_PROXY_URL ortam değişkeniyle kendi ince proxy servisinize bağlanır.
pub struct CurseForgeProxyClient {
    http: Client,
    proxy_base: Option<String>,
}

impl CurseForgeProxyClient {
    pub fn from_env(http: Client) -> Self {
        let proxy_base = std::env::var("KUZGUN_CF_PROXY_URL")
            .ok()
            .filter(|s| !s.trim().is_empty());
        Self { http, proxy_base }
    }

    pub async fn search(
        &self,
        query: &str,
        mc_version: &str,
        loader: &str,
    ) -> Result<Vec<ContentSearchHit>> {
        let Some(base) = &self.proxy_base else {
            return Err(LauncherError::Process(
                "CurseForge proxy URL tanımlı değil (KUZGUN_CF_PROXY_URL).".into(),
            ));
        };

        Ok(self
            .http
            .get(format!("{}/search", base.trim_end_matches('/')))
            .query(&[
                ("query", query),
                ("gameVersion", mc_version),
                ("loader", loader),
            ])
            .send()
            .await?
            .error_for_status()?
            .json::<Vec<ContentSearchHit>>()
            .await?)
    }
}
