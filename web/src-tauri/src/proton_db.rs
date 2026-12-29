//! How well a Windows game runs on Linux, as reported by players on ProtonDB.
//!
//! One small file per Steam app. A game nobody has reported on has no file, and
//! that is an answer rather than a failure. Whether the game has a Linux build
//! of its own comes from its store page, because ProtonDB does not say.

use serde::{Deserialize, Serialize};

const REPORTS: &str = "https://www.protondb.com/api/v1/reports/summaries";

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Summary {
    tier: String,
    trending_tier: String,
    total: u64,
}

/// What Orbit keeps with the game.
#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub app_id: u64,
    /// `native`, a ProtonDB tier, or `unknown` when nobody has reported.
    pub tier: String,
    /// What recent reports say, when that is a different tier.
    pub lately: Option<String>,
    pub total: u64,
}

impl Report {
    fn new(app_id: u64, native: bool, summary: Option<Summary>) -> Self {
        let summary = summary.unwrap_or_default();
        let known = |tier: &str| matches!(tier, "platinum" | "gold" | "silver" | "bronze" | "borked");
        let tier = if native {
            "native"
        } else if known(&summary.tier) {
            &summary.tier
        } else {
            // `pending` means too few reports to say, which is not knowing.
            "unknown"
        };
        let lately = (tier != "native" && tier != "unknown" && known(&summary.trending_tier) && summary.trending_tier != tier)
            .then(|| summary.trending_tier.clone());
        Self { app_id, tier: tier.into(), lately, total: summary.total }
    }
}

async fn summary(client: &reqwest::Client, app_id: u64) -> Result<Option<Summary>, String> {
    let response = client
        .get(format!("{REPORTS}/{app_id}.json"))
        .send()
        .await
        .map_err(|e| format!("ProtonDB is unreachable: {e}"))?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    response
        .error_for_status()
        .map_err(|e| format!("ProtonDB did not answer: {e}"))?
        .json()
        .await
        .map(Some)
        .map_err(|e| format!("ProtonDB answered something unexpected: {e}"))
}

pub async fn report(app_id: u64) -> Result<Report, String> {
    let client = crate::metadata::client()?;
    let page_client = client.clone();
    let page = tokio::spawn(async move { crate::metadata::runs_on_linux(&page_client, app_id).await });
    let summary = summary(&client, app_id).await?;
    // Without a store page the reports still stand on their own.
    let native = page.await.unwrap_or(false);
    Ok(Report::new(app_id, native, summary))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(json: &str) -> Option<Summary> {
        Some(serde_json::from_str(json).unwrap())
    }

    #[test]
    fn a_report_keeps_the_tier_and_says_when_lately_differs() {
        let report = Report::new(7, false, read(r#"{"bestReportedTier":"platinum","confidence":"strong","score":0.7,"tier":"gold","total":321,"trendingTier":"platinum"}"#));
        assert_eq!(report, Report { app_id: 7, tier: "gold".into(), lately: Some("platinum".into()), total: 321 });
        let steady = Report::new(7, false, read(r#"{"tier":"gold","trendingTier":"gold","total":9}"#));
        assert_eq!(steady.lately, None);
    }

    #[test]
    fn too_few_reports_is_not_knowing_and_a_linux_build_wins() {
        assert_eq!(Report::new(7, false, None).tier, "unknown");
        assert_eq!(Report::new(7, false, read(r#"{"tier":"pending","total":2}"#)).tier, "unknown");
        assert_eq!(Report::new(7, true, read(r#"{"tier":"silver","trendingTier":"gold"}"#)).lately, None);
        assert_eq!(Report::new(7, true, None).tier, "native");
    }
}
