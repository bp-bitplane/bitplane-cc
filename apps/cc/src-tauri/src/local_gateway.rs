//! cc's own gateway: the bundled `bpg-server`, started on demand. The webview
//! connects to it itself; this only makes sure that one runs.

use std::os::unix::fs::OpenOptionsExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::ExitStatus;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};

use tokio_tungstenite::tungstenite;

pub const URL: &str = "http://127.0.0.1:7420";
const START_TIMEOUT: Duration = Duration::from_secs(5);

pub struct LocalGateway {
    /// `http://<host>:<port>`.
    pub url: String,
    pub exe: PathBuf,
    /// Holds the start lock and the log of the gateway cc started.
    pub state_dir: PathBuf,
    /// Added to the environment of a gateway cc starts.
    pub env: Vec<(String, String)>,
}

enum Probe {
    Up,
    Refused,
    Other(String),
}

impl LocalGateway {
    /// Starts the gateway unless one answers. Something else answering there is
    /// an error, never a second start.
    pub async fn ensure_running(&self) -> Result<(), String> {
        if let Some(result) = self.answered().await {
            return result;
        }
        let _lock = start_lock(&self.state_dir)
            .await
            .map_err(|error| format!("couldn't take the gateway start lock: {error}"))?;
        // Whoever held the lock may have started one.
        if let Some(result) = self.answered().await {
            return result;
        }
        let log = self.state_dir.join("gateway.log");
        let logged_before = std::fs::metadata(&log).map_or(0, |meta| meta.len());
        let exited = self
            .spawn(&log)
            .map_err(|error| format!("couldn't start the local gateway: {error}"))?;
        let deadline = Instant::now() + START_TIMEOUT;
        let mut delay = Duration::from_millis(20);
        loop {
            tokio::time::sleep(delay).await;
            if let Some(result) = self.answered().await {
                return result;
            }
            if exited.get().is_some() {
                return Err(format!(
                    "the local gateway exited: {}",
                    log_since(&log, logged_before)
                ));
            }
            if Instant::now() >= deadline {
                return Err(format!(
                    "the local gateway didn't answer within {}s; see {}",
                    START_TIMEOUT.as_secs(),
                    log.display()
                ));
            }
            delay = (delay * 2).min(Duration::from_millis(200));
        }
    }

    /// `None` when nothing listens at the gateway's address.
    async fn answered(&self) -> Option<Result<(), String>> {
        match probe(&self.url).await {
            Probe::Up => Some(Ok(())),
            Probe::Refused => None,
            Probe::Other(why) => Some(Err(format!(
                "something at {} answers, but not as a bitplane gateway ({why})",
                self.url
            ))),
        }
    }

    /// In its own session, so it outlives cc.
    fn spawn(&self, log: &Path) -> std::io::Result<Arc<OnceLock<ExitStatus>>> {
        let log = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .mode(0o600)
            .open(log)?;
        let mut command = std::process::Command::new(&self.exe);
        command
            .args(["--listen", address(&self.url), "--on-demand"])
            .envs(self.env.iter().map(|(key, value)| (key, value)))
            .stdin(std::process::Stdio::null())
            .stdout(log.try_clone()?)
            .stderr(log);
        // SAFETY: setsid is async-signal-safe and touches no parent state.
        unsafe {
            command.pre_exec(|| {
                if libc::setsid() == -1 {
                    return Err(std::io::Error::last_os_error());
                }
                Ok(())
            });
        }
        let mut child = command.spawn()?;
        let exited = Arc::new(OnceLock::new());
        let set = exited.clone();
        // Reaps the gateway if it exits while cc still runs.
        std::thread::spawn(move || {
            if let Ok(status) = child.wait() {
                let _ = set.set(status);
            }
        });
        Ok(exited)
    }
}

/// `http(s)://host:port`, without a trailing slash.
pub fn normalize_url(url: &str) -> Result<String, String> {
    let url = url.trim().trim_end_matches('/');
    let valid = url
        .strip_prefix("http://")
        .or_else(|| url.strip_prefix("https://"))
        .is_some_and(|rest| {
            !rest.is_empty() && !rest.contains('/') && !rest.contains(char::is_whitespace)
        });
    if valid {
        Ok(url.to_string())
    } else {
        Err(format!("{url} isn't a gateway URL like http://host:7420"))
    }
}

/// Opens and drops a gateway connection; a gateway upgrades every request
/// without an `Origin`.
async fn probe(url: &str) -> Probe {
    let ws = format!("ws://{}/ws", address(url));
    match tokio::time::timeout(START_TIMEOUT, tokio_tungstenite::connect_async(ws)).await {
        Ok(Ok(_)) => Probe::Up,
        Ok(Err(tungstenite::Error::Io(error)))
            if error.kind() == std::io::ErrorKind::ConnectionRefused =>
        {
            Probe::Refused
        }
        Ok(Err(error)) => Probe::Other(error.to_string()),
        Err(_) => Probe::Other("it never replied".into()),
    }
}

fn address(url: &str) -> &str {
    url.split_once("://").map_or(url, |(_, rest)| rest)
}

/// One starter at a time.
async fn start_lock(state_dir: &Path) -> std::io::Result<std::fs::File> {
    std::fs::create_dir_all(state_dir)?;
    let file = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .mode(0o600)
        .open(state_dir.join("start.lock"))?;
    tokio::task::spawn_blocking(move || {
        file.lock()?;
        Ok(file)
    })
    .await
    .expect("the lock task never panics")
}

/// What a started gateway wrote to `log` past `offset`, e.g. why its
/// `config.toml` is invalid.
fn log_since(log: &Path, offset: u64) -> String {
    let text = std::fs::read(log).unwrap_or_default();
    let text = String::from_utf8_lossy(text.get(offset as usize..).unwrap_or_default());
    let text = text.trim();
    if text.is_empty() {
        "it wrote nothing".into()
    } else {
        text.into()
    }
}
