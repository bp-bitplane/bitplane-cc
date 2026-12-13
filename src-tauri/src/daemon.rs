//! cc's one connection to this host's bitplane-sessiond, shared by every
//! window. It starts the bundled daemon when none answers and reconnects when
//! the connection drops.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use std::future::Future;
use std::pin::pin;
use std::task::Poll;

use bitplane_protocol::hello::{Capability, DaemonShutdownParams};
use bitplane_protocol::session::{SessionBusyResult, SessionListResult, SessionRef};
use bitplane_protocol::{ErrorCode, Frame, HelloResult, Notification, PROTOCOL_VERSION, method};
use bitplane_sessiond::autostart::{StartError, connect_or_start};
use bitplane_sessiond::client::{ClientError, Handle, Streams};
use bitplane_sessiond::paths::Dirs;
use bitplane_sessiond::pidfile;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;
use tokio::sync::Notify;

/// The client name cc gives in `hello`.
pub const CLIENT_NAME: &str = "bitplane-cc";

const RETRY_MIN: Duration = Duration::from_millis(250);
const RETRY_MAX: Duration = Duration::from_secs(5);
/// How long a daemon handed over may take to save its sessions and exit.
const EXIT_TIMEOUT: Duration = Duration::from_secs(15);
/// A daemon restart's only timer: a shutdown left unanswered this long leaves
/// cc on the old instance.
const SHUTDOWN_REPLY_TIMEOUT: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum DaemonStatus {
    Connecting,
    Connected {
        version: String,
        instance: String,
        /// The daemon is a different instance from the one cc was last
        /// connected to; a reconnect to the same one is a blip.
        restarted: bool,
        modules: Vec<ModuleStatus>,
        /// cc ships a newer daemon build, waiting on these busy sessions.
        update: Option<PendingUpdate>,
        /// How the instance loaded the host's settings file.
        settings: SettingsSummary,
    },
    /// cc asked the daemon to shut down so a new instance restores the
    /// sessions; ends on the next `hello`, or in `Failed`.
    Restarting,
    Failed {
        message: String,
        /// The daemon's log, when it was started and never answered.
        log: Option<String>,
        /// A daemon restart failed: no new instance came up.
        daemon_restart: bool,
    },
}

/// `hello.settings`: enough to badge the host without `settings.get`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SettingsSummary {
    /// The file was not loaded: invalid TOML or a newer `version`.
    pub error: Option<String>,
    pub capture_error: Option<String>,
    pub warnings: u32,
}

/// Handing the sessions to cc's daemon restarts these busy ones (ADR 0036).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PendingUpdate {
    pub busy: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ModuleStatus {
    pub module: String,
    pub available: bool,
    /// Why it is unavailable, naming the fix.
    pub reason: Option<String>,
}

/// Where the daemon runs, for the daemon info dialog.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DaemonInfo {
    /// The last `hello` reply as pretty JSON; kept after a drop.
    pub hello: Option<String>,
    /// From the pidfile, which only the lock holder writes.
    pub pid: Option<u32>,
    /// The running daemon's executable, which may not be cc's bundled one.
    pub executable: Option<String>,
    pub bundled: String,
    pub socket: Option<String>,
    pub log: Option<String>,
    /// When the running daemon took its pidfile, in Unix milliseconds.
    pub started_at: Option<f64>,
    /// This host's name.
    pub host: String,
}

pub type OnChange = Arc<dyn Fn(DaemonStatus) + Send + Sync>;

/// What follows the daemon's state: told about every connection, then fed
/// its events and frames in the order they arrive.
pub trait Subscriber: Send + Sync {
    /// A new connection, after a blip or to a new instance alike: whatever
    /// lived on the previous one (attachments) is gone.
    fn connected(&self, handle: Handle);
    fn event(&self, event: Notification);
    fn frame(&self, frame: Frame);
}

/// A failed daemon call.
#[derive(Debug)]
pub(crate) enum Failure {
    Disconnected,
    Rpc(ErrorCode, String),
    Other(String),
}

pub struct DaemonLink {
    dirs: Result<Dirs, String>,
    exe: PathBuf,
    status: Mutex<DaemonStatus>,
    handle: Mutex<Option<Handle>>,
    hello: Mutex<Option<HelloResult>>,
    retry: Notify,
    on_change: OnChange,
    subscribers: Mutex<Vec<Arc<dyn Subscriber>>>,
    /// The build of the daemon cc ships; unset, cc keeps any daemon it finds.
    shipped: OnceLock<String>,
    /// At most one handover per run, so a daemon cc can't replace never
    /// restarts in a loop.
    handed_over: AtomicBool,
    update_now: Notify,
    /// The instance a daemon restart is replacing, from the shutdown request
    /// until the next connection attempt.
    restarting: Mutex<Option<String>>,
}

impl DaemonLink {
    /// `exe` is the daemon binary to start when none answers.
    pub fn new(dirs: Result<Dirs, String>, exe: PathBuf, on_change: OnChange) -> Arc<Self> {
        Arc::new(Self {
            dirs,
            exe,
            status: Mutex::new(DaemonStatus::Connecting),
            handle: Mutex::new(None),
            hello: Mutex::new(None),
            retry: Notify::new(),
            on_change,
            subscribers: Mutex::default(),
            shipped: OnceLock::new(),
            handed_over: AtomicBool::new(false),
            update_now: Notify::new(),
            restarting: Mutex::new(None),
        })
    }

    /// Hands the sessions over to cc's daemon whenever another build runs
    /// (ADR 0036). Call before [`DaemonLink::start`].
    pub fn ships(&self, build: String) {
        let _ = self.shipped.set(build);
    }

    /// Hands the sessions over now, though some are busy.
    pub fn update_now(&self) {
        self.update_now.notify_one();
    }

    /// Runs the connection for the rest of the app's life. Needs a tokio
    /// runtime.
    pub fn start(self: &Arc<Self>) {
        tokio::spawn(Arc::clone(self).supervise());
    }

    /// Subscribe before [`DaemonLink::start`], or the first connection is missed.
    pub fn subscribe(&self, subscriber: Arc<dyn Subscriber>) {
        self.subscribers.lock().unwrap().push(subscriber);
    }

    pub fn status(&self) -> DaemonStatus {
        self.status.lock().unwrap().clone()
    }

    /// The live connection, while there is one.
    pub fn handle(&self) -> Option<Handle> {
        self.handle.lock().unwrap().clone()
    }

    /// The last `hello` reply, as the daemon sent it; kept after a drop.
    pub fn hello(&self) -> Option<HelloResult> {
        self.hello.lock().unwrap().clone()
    }

    /// A module's entry in the last `hello` reply.
    pub fn capability(&self, module: &str) -> Option<Capability> {
        let hello = self.hello.lock().unwrap();
        hello
            .as_ref()?
            .capabilities
            .iter()
            .find(|capability| capability.module == module)
            .cloned()
    }

    pub fn info(&self) -> DaemonInfo {
        let dirs = self.dirs.as_ref().ok();
        let pid = dirs
            .and_then(|dirs| std::fs::read_to_string(dirs.pidfile()).ok())
            .and_then(|pid| pid.trim().parse().ok());
        DaemonInfo {
            hello: self
                .hello()
                .and_then(|hello| serde_json::to_string_pretty(&hello).ok()),
            pid,
            executable: pid.and_then(executable_of),
            bundled: self.exe.display().to_string(),
            socket: dirs.map(|dirs| dirs.socket().display().to_string()),
            log: dirs.map(|dirs| dirs.log().display().to_string()),
            started_at: dirs
                .and_then(|dirs| std::fs::metadata(dirs.pidfile()).ok()?.modified().ok())
                .and_then(|at| at.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|since| since.as_millis() as f64),
            host: host_name(),
        }
    }

    /// Asks the daemon to save its sessions and exit; the reconnect starts a
    /// new instance, which restores them. An error means the daemon refused
    /// or didn't reply in time, and cc is still connected to it.
    pub async fn restart(&self) -> Result<(), String> {
        let previous = self.status();
        let (DaemonStatus::Connected { instance, .. }, Some(handle)) = (&previous, self.handle())
        else {
            return Err(Failure::Disconnected.to_string());
        };
        *self.restarting.lock().unwrap() = Some(instance.clone());
        self.set_status(DaemonStatus::Restarting);
        let params = DaemonShutdownParams { restore: true };
        let reply = tokio::time::timeout(
            SHUTDOWN_REPLY_TIMEOUT,
            call::<Value>(&handle, method::DAEMON_SHUTDOWN, params),
        )
        .await;
        let error = match reply {
            Ok(Ok(_) | Err(Failure::Disconnected)) => return Ok(()),
            Ok(Err(failure)) => failure.to_string(),
            Err(_) => "no reply".to_string(),
        };
        self.restarting.lock().unwrap().take();
        self.set_status(previous);
        Err(error)
    }

    /// Tries again at once instead of waiting out the backoff.
    pub fn retry(&self) {
        self.retry.notify_one();
    }

    async fn supervise(self: Arc<Self>) {
        let mut previous: Option<String> = None;
        let mut delay = RETRY_MIN;
        // Until a connection succeeds, a failure is the restart's.
        let mut daemon_restart_failed = false;
        loop {
            self.retire_older_versions().await;
            match self.connect().await {
                Ok((handle, mut streams, hello)) => {
                    let replaced = self.restarting.lock().unwrap().take();
                    if replaced.as_ref() == Some(&hello.daemon.instance) {
                        self.set_status(DaemonStatus::Failed {
                            message: "the daemon didn't shut down".into(),
                            log: None,
                            daemon_restart: true,
                        });
                        drop((handle, streams));
                        self.retry.notified().await;
                        continue;
                    }
                    daemon_restart_failed = false;
                    let mut update = None;
                    if self.outdated(&hello) {
                        match busy_sessions(&handle).await {
                            0 => {
                                self.hand_over(&handle).await;
                                continue;
                            }
                            busy => update = Some(PendingUpdate { busy }),
                        }
                    }
                    let instance = hello.daemon.instance.clone();
                    let restarted = previous.as_ref().is_some_and(|last| *last != instance);
                    previous = Some(instance);
                    delay = RETRY_MIN;
                    *self.handle.lock().unwrap() = Some(handle.clone());
                    *self.hello.lock().unwrap() = Some(hello.clone());
                    self.set_status(connected(hello, restarted, update.clone()));
                    for subscriber in self.subscribers() {
                        subscriber.connected(handle.clone());
                    }
                    loop {
                        let incoming = tokio::select! {
                            incoming = next_incoming(&mut streams) => incoming,
                            () = self.update_now.notified(), if update.is_some() => {
                                self.hand_over(&handle).await;
                                break;
                            }
                        };
                        let Some(incoming) = incoming else { break };
                        for subscriber in self.subscribers() {
                            match &incoming {
                                Incoming::Event(event) => subscriber.event(event.clone()),
                                Incoming::Frame(frame) => subscriber.frame(frame.clone()),
                            }
                        }
                    }
                    self.handle.lock().unwrap().take();
                    if self.restarting.lock().unwrap().is_none() {
                        self.set_status(DaemonStatus::Connecting);
                    }
                }
                // Stays failed while retrying, so the banner doesn't flicker.
                Err((message, log)) => {
                    daemon_restart_failed |= self.restarting.lock().unwrap().take().is_some();
                    self.set_status(DaemonStatus::Failed {
                        message,
                        log,
                        daemon_restart: daemon_restart_failed,
                    });
                    tokio::select! {
                        () = tokio::time::sleep(delay) => {}
                        () = self.retry.notified() => {}
                    }
                    delay = (delay * 2).min(RETRY_MAX);
                }
            }
        }
    }

    /// On failure, why and the daemon's log when it was started.
    async fn connect(&self) -> Result<(Handle, Streams, HelloResult), (String, Option<String>)> {
        let dirs = self
            .dirs
            .as_ref()
            .map_err(|message| (message.clone(), None))?;
        let client = connect_or_start(dirs, &self.exe)
            .await
            .map_err(|error| match &error {
                StartError::Timeout { log } => (error.to_string(), Some(log.display().to_string())),
                StartError::Spawn(_) => (error.to_string(), None),
            })?;
        let hello = client
            .hello(CLIENT_NAME)
            .await
            .map_err(|error| (format!("the daemon refused cc: {error}"), None))?;
        let (handle, streams) = client.split();
        Ok((handle, streams, hello))
    }

    /// Whether the daemon is another build than the one cc ships, and cc
    /// hasn't handed over yet this run. A daemon that reports no build is one.
    fn outdated(&self, hello: &HelloResult) -> bool {
        let Some(shipped) = self.shipped.get() else {
            return false;
        };
        !self.handed_over.load(Ordering::SeqCst) && hello.daemon.build.as_ref() != Some(shipped)
    }

    /// Asks the daemon to save its sessions for the next one and exit, and
    /// waits for it: the next only adopts them once its lock is free.
    async fn hand_over(&self, handle: &Handle) {
        self.handed_over.store(true, Ordering::SeqCst);
        let params = DaemonShutdownParams { restore: true };
        if let Err(failure) = call::<Value>(handle, method::DAEMON_SHUTDOWN, params).await
            && !matches!(failure, Failure::Disconnected)
        {
            eprintln!("bitplane-cc: the old daemon refused to hand over: {failure}");
            return;
        }
        if let Ok(dirs) = &self.dirs {
            wait_for_exit(&dirs.pidfile()).await;
        }
    }

    /// Stops the daemons an update to a newer protocol version left behind,
    /// so this version's adopts their sessions. cc can't speak their
    /// protocol, so SIGTERM, which saves them for restore as a shutdown does.
    async fn retire_older_versions(&self) {
        let (Some(_), Ok(dirs)) = (self.shipped.get(), &self.dirs) else {
            return;
        };
        for older in dirs.other_versions() {
            let version = older
                .runtime
                .file_name()
                .and_then(|name| name.to_str()?.parse().ok());
            if !version.is_some_and(|version: u32| version < PROTOCOL_VERSION) {
                continue;
            }
            let pidfile = older.pidfile();
            if !matches!(pidfile::try_lock(&pidfile), Ok(None)) {
                continue;
            }
            let Some(pid) = std::fs::read_to_string(&pidfile)
                .ok()
                .and_then(|pid| pid.trim().parse::<i32>().ok())
                .filter(|pid| *pid > 0)
            else {
                continue;
            };
            // SAFETY: kill has no memory preconditions.
            unsafe { libc::kill(pid, libc::SIGTERM) };
            wait_for_exit(&pidfile).await;
        }
    }

    fn subscribers(&self) -> Vec<Arc<dyn Subscriber>> {
        self.subscribers.lock().unwrap().clone()
    }

    fn set_status(&self, status: DaemonStatus) {
        let mut current = self.status.lock().unwrap();
        if *current != status {
            *current = status.clone();
            drop(current);
            (self.on_change)(status);
        }
    }
}

impl std::fmt::Display for Failure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Failure::Disconnected => f.write_str("the session daemon isn't connected"),
            Failure::Rpc(_, message) | Failure::Other(message) => f.write_str(message),
        }
    }
}

/// Calls `method` on the daemon; a `null` `params` is sent as none.
pub(crate) async fn call<T: DeserializeOwned>(
    handle: &Handle,
    method: &str,
    params: impl Serialize,
) -> Result<T, Failure> {
    let params = serde_json::to_value(params).expect("protocol types serialize");
    let params = (!params.is_null()).then_some(params);
    match handle.call(method, params).await {
        Ok(value) => serde_json::from_value(value)
            .map_err(|error| Failure::Other(format!("unexpected reply to {method}: {error}"))),
        Err(ClientError::Rpc(error)) => Err(match error.protocol_code() {
            Some(code) => Failure::Rpc(code, error.message),
            None => Failure::Other(error.message),
        }),
        Err(ClientError::Closed) => Err(Failure::Disconnected),
        Err(error) => Err(Failure::Other(error.to_string())),
    }
}

/// An event's params, or `None` when they don't parse as `T`.
pub(crate) fn params<T: DeserializeOwned>(params: Option<Value>) -> Option<T> {
    serde_json::from_value(params?).ok()
}

enum Incoming {
    Event(Notification),
    Frame(Frame),
}

/// The next event or frame, whichever is ready; `None` once the connection
/// dropped. Each poll makes fresh `recv` futures: they are cancel-safe.
async fn next_incoming(streams: &mut Streams) -> Option<Incoming> {
    std::future::poll_fn(|cx| {
        if let Poll::Ready(Some(frame)) = pin!(streams.next_frame()).poll(cx) {
            return Poll::Ready(Some(Incoming::Frame(frame)));
        }
        pin!(streams.next_event())
            .poll(cx)
            .map(|event| event.map(Incoming::Event))
    })
    .await
}

/// How many sessions a restart would interrupt; one that can't be asked
/// counts as busy.
async fn busy_sessions(handle: &Handle) -> u32 {
    let Ok(SessionListResult { sessions }) = call(handle, method::SESSION_LIST, ()).await else {
        return 0;
    };
    let mut busy = 0;
    for session in sessions {
        let params = SessionRef {
            session: session.id,
        };
        let reply = call::<SessionBusyResult>(handle, method::SESSION_BUSY, params).await;
        if reply.is_ok_and(|reply| !reply.busy) {
            continue;
        }
        busy += 1;
    }
    busy
}

/// Until the daemon holding `pidfile` has exited, or [`EXIT_TIMEOUT`].
async fn wait_for_exit(pidfile: &Path) {
    let deadline = Instant::now() + EXIT_TIMEOUT;
    while matches!(pidfile::try_lock(pidfile), Ok(None)) && Instant::now() < deadline {
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}

fn connected(hello: HelloResult, restarted: bool, update: Option<PendingUpdate>) -> DaemonStatus {
    DaemonStatus::Connected {
        version: hello.daemon.version,
        instance: hello.daemon.instance,
        restarted,
        update,
        settings: SettingsSummary {
            error: hello.settings.error,
            capture_error: hello.settings.capture_error,
            warnings: hello.settings.warnings,
        },
        modules: hello
            .capabilities
            .into_iter()
            .map(|capability| ModuleStatus {
                module: capability.module,
                available: capability.available,
                reason: capability.reason,
            })
            .collect(),
    }
}

fn host_name() -> String {
    let mut buf = [0u8; 256];
    // SAFETY: gethostname writes at most `buf.len()` bytes into `buf`.
    let ok = unsafe { libc::gethostname(buf.as_mut_ptr().cast(), buf.len()) } == 0;
    let len = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
    let name = String::from_utf8_lossy(&buf[..len]);
    let name = name.trim_end_matches(".local");
    if ok && !name.is_empty() {
        name.to_string()
    } else {
        "This computer".into()
    }
}

#[cfg(target_os = "macos")]
fn executable_of(pid: u32) -> Option<String> {
    let mut buf = vec![0u8; libc::PROC_PIDPATHINFO_MAXSIZE as usize];
    // SAFETY: proc_pidpath writes at most `buf.len()` bytes into `buf`.
    let len = unsafe { libc::proc_pidpath(pid as i32, buf.as_mut_ptr().cast(), buf.len() as u32) };
    (len > 0).then(|| String::from_utf8_lossy(&buf[..len as usize]).into_owned())
}

#[cfg(not(target_os = "macos"))]
fn executable_of(pid: u32) -> Option<String> {
    let path = std::fs::read_link(format!("/proc/{pid}/exe")).ok()?;
    Some(path.display().to_string())
}
