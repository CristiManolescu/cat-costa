use anyhow::{Context, Result, anyhow, bail};
use std::{
    collections::HashMap,
    sync::Mutex,
    thread::sleep,
    time::{Duration, Instant},
};

const USER_AGENT: &str = "Mozilla/5.0 (compatible; homes-crawler/1.0)";
const MAX_BODY: u64 = 40 * 1024 * 1024;

/// The site refused us. We stop using it instead of trying to get around it.
#[derive(Debug)]
pub struct Blocked(pub u16);

impl std::fmt::Display for Blocked {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(f, "the site refused the crawler (HTTP {})", self.0)
    }
}
impl std::error::Error for Blocked {}

pub struct Http {
    agent: ureq::Agent,
    delay: Duration,
    next_slot: Mutex<HashMap<String, Instant>>,
}

impl Http {
    pub fn new(delay: Duration) -> Self {
        let agent = ureq::Agent::config_builder()
            .user_agent(USER_AGENT)
            .timeout_global(Some(Duration::from_secs(40)))
            .http_status_as_error(false)
            .build()
            .into();
        Self {
            agent,
            delay,
            next_slot: Mutex::default(),
        }
    }

    /// Waits until this host may be contacted again. Hosts don't delay each other.
    fn pace(&self, url: &str) {
        let host = url.split('/').nth(2).unwrap_or_default().to_string();
        let now = Instant::now();
        let slot = {
            let mut slots = self.next_slot.lock().unwrap();
            let slot = slots.get(&host).copied().unwrap_or(now).max(now);
            slots.insert(host, slot + self.delay);
            slot
        };
        sleep(slot - now);
    }

    pub fn page(&self, url: &str) -> Result<String> {
        let mut last = anyhow!("no attempt made");
        for attempt in 0..3u32 {
            if attempt > 0 {
                sleep(Duration::from_secs(5 * u64::from(attempt)));
            }
            self.pace(url);
            let mut res = match self.agent.get(url).header("Accept-Language", "ro").call() {
                Ok(res) => res,
                Err(e) => {
                    last = e.into();
                    continue;
                }
            };
            match res.status().as_u16() {
                200 => {
                    return res
                        .body_mut()
                        .with_config()
                        .limit(MAX_BODY)
                        .read_to_string()
                        .with_context(|| format!("reading {url}"));
                }
                code @ (401 | 403) => return Err(Blocked(code).into()),
                429 if attempt == 2 => return Err(Blocked(429).into()),
                code @ (429 | 500..=599) => last = anyhow!("HTTP {code}"),
                code => bail!("HTTP {code} for {url}"),
            }
        }
        Err(last.context(format!("fetching {url}")))
    }

    /// Downloads an image; returns its bytes and file extension.
    pub fn image(&self, url: &str) -> Result<(Vec<u8>, &'static str)> {
        let mut res = self.agent.get(url).header("Accept", "image/jpeg").call()?;
        if res.status() != 200 {
            bail!("HTTP {} for {url}", res.status());
        }
        let ext = match res
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
        {
            Some(t) if t.starts_with("image/jpeg") => "jpg",
            Some(t) if t.starts_with("image/webp") => "webp",
            Some(t) if t.starts_with("image/png") => "png",
            Some(t) if t.starts_with("image/avif") => "avif",
            other => bail!("not an image ({other:?}): {url}"),
        };
        Ok((
            res.body_mut().with_config().limit(MAX_BODY).read_to_vec()?,
            ext,
        ))
    }
}
