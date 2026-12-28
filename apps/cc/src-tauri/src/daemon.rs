//! cc's one connection to a host's bitplane-sessiond, shared by every
//! window. Every connection goes through a gateway: cc's own on-demand local
//! gateway, which it starts when nothing answers, reaches this machine as the
//! `local` host. The link reconnects when the connection drops.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use std::future::Future;
use std::pin::pin;
use std::task::Poll;

use bitplane_protocol::gateway::{GatewayHostsRestartParams, HostRun, HostTransport, close};
use bitplane_protocol::hello::Capability;
use bitplane_protocol::{ErrorCode, Frame, HelloResult, Notification, method};
use bitplane_sessiond::paths::{Dirs, Layout};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;
use tokio::sync::Notify;
use tokio::task::JoinHandle;

use crate::backoff::Backoff;
use crate::gateway::{self, ClientError, Handle, Streams};
use crate::gateway_link::{GatewayLink, GatewayState};

/// The client name cc gives in `hello`.
pub const CLIENT_NAME: &str = "bitplane-cc";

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
        /// How the instance loaded the host's settings file.
        settings: SettingsSummary,
    },
    /// The host's gateway is restarting its daemon, asked by this client or
    /// another (a `4004` close); ends on the next `hello`, or in `Failed`.
    Restarting,
    Failed {
        message: String,
        /// The gateway's log, when cc started it and it never answered.
        log: Option<String>,
        /// A daemon restart failed: no new instance came up.
        daemon_restart: bool,
        /// The gateway itself couldn't be reached or started; there is no
        /// fallback.
        gateway: bool,
    },
}

/// A host, as cc keys it: the same host id on two gateways is two hosts.
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HostKey {
    pub gateway: String,
    pub host: String,
}

/// Which gateway a link goes through, and how to start it.
#[derive(Debug, Clone)]
pub struct GatewayConfig {
    /// `http://<host>:<port>`.
    pub url: String,
    /// cc's bundled `bpg-server`, started on demand when nothing answers;
    /// `None` never starts one.
    pub start: Option<PathBuf>,
    /// `$BITPLANE_HOME_DIR/.bitplane/gateway/state`: the start lock and the
    /// log of a gateway cc started.
    pub state_dir: PathBuf,
    /// Added to a started gateway's environment; empty but in tests.
    pub start_env: Vec<(String, String)>,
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
    /// The gateway's URL.
    pub gateway: String,
    /// Its last `gateway.hello` reply as pretty JSON.
    pub gateway_hello: Option<String>,
    /// From the pidfile, which only the lock holder writes.
    pub pid: Option<u32>,
    /// The running daemon's executable.
    pub executable: Option<String>,
    /// cc's bundled gateway.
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
    /// The connection dropped; nothing sent until the next
    /// [`Subscriber::connected`] reaches the daemon.
    fn disconnected(&self) {}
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
    gateway: Arc<GatewayLink>,
    /// Started and stopped with this link: made by [`DaemonLink::new`].
    owns_gateway: bool,
    host: HostKey,
    status: Mutex<DaemonStatus>,
    handle: Mutex<Option<Handle>>,
    hello: Mutex<Option<HelloResult>>,
    retry: Notify,
    task: Mutex<Option<JoinHandle<()>>>,
    on_change: OnChange,
    subscribers: Mutex<Vec<Arc<dyn Subscriber>>>,
    /// A daemon restart is under way, from the request or the `4004` close
    /// until the next connection attempt.
    restarting: AtomicBool,
}

impl DaemonLink {
    /// The `local` host through a gateway connection of its own.
    pub fn new(gateway: GatewayConfig, on_change: OnChange) -> Arc<Self> {
        Self::build(GatewayLink::new(gateway), true, LOCAL_HOST, on_change)
    }

    /// Host `host` through `gateway`, which the caller starts.
    pub fn on(gateway: &Arc<GatewayLink>, host: &str, on_change: OnChange) -> Arc<Self> {
        Self::build(Arc::clone(gateway), false, host, on_change)
    }

    fn build(
        gateway: Arc<GatewayLink>,
        owns_gateway: bool,
        host: &str,
        on_change: OnChange,
    ) -> Arc<Self> {
        let host = HostKey {
            gateway: gateway.url().to_string(),
            host: host.into(),
        };
        Arc::new(Self {
            gateway,
            owns_gateway,
            host,
            status: Mutex::new(DaemonStatus::Connecting),
            handle: Mutex::new(None),
            hello: Mutex::new(None),
            retry: Notify::new(),
            task: Mutex::new(None),
            on_change,
            subscribers: Mutex::default(),
            restarting: AtomicBool::new(false),
        })
    }

    pub fn host(&self) -> &HostKey {
        &self.host
    }

    /// Whether the host's plane roots are on this disk: a local instance on
    /// a loopback gateway. An SSH port-forward to a remote gateway also
    /// looks loopback.
    pub fn is_on_this_machine(&self) -> bool {
        self.transport() == Some(HostTransport::Local)
            && crate::gateway::is_loopback(self.gateway.url())
    }

    /// The host's transport in the gateway's host list.
    pub fn transport(&self) -> Option<HostTransport> {
        Some(self.gateway.state().host(&self.host.host)?.transport)
    }

    /// The icon the gateway's config names for the host.
    pub fn icon(&self) -> Option<String> {
        self.gateway.state().host(&self.host.host)?.icon.clone()
    }

    /// Who runs the host's daemon, from the gateway's host list.
    pub fn run(&self) -> Option<HostRun> {
        Some(self.gateway.state().host(&self.host.host)?.run)
    }

    /// Runs the connection for the rest of the app's life, or until
    /// [`DaemonLink::stop`]. Needs a tokio runtime.
    pub fn start(self: &Arc<Self>) {
        if self.owns_gateway {
            self.gateway.start();
        }
        *self.task.lock().unwrap() = Some(tokio::spawn(Arc::clone(self).supervise()));
    }

    /// Closes the host connection for good: the host left its gateway's list.
    pub fn stop(&self) {
        if let Some(task) = self.task.lock().unwrap().take() {
            task.abort();
        }
        if let Some(handle) = self.handle.lock().unwrap().take() {
            handle.close();
        }
        if self.owns_gateway {
            self.gateway.stop();
        }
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
        let hello = self.hello();
        let dirs = hello
            .as_ref()
            .filter(|_| self.is_on_this_machine())
            .and_then(|hello| {
                local_dirs(
                    &self.host.host,
                    &hello.daemon.version,
                    &self.gateway.config().start_env,
                )
            });
        let dirs = dirs.as_ref();
        let pid = dirs
            .and_then(|dirs| std::fs::read_to_string(dirs.pidfile()).ok())
            .and_then(|pid| pid.trim().parse().ok());
        let gateway_hello = match self.gateway.state() {
            GatewayState::Connected { hello, .. } => serde_json::to_string_pretty(&hello).ok(),
            _ => None,
        };
        DaemonInfo {
            hello: hello.and_then(|hello| serde_json::to_string_pretty(&hello).ok()),
            gateway: self.gateway.url().to_string(),
            gateway_hello,
            pid,
            executable: pid.and_then(executable_of),
            bundled: self
                .gateway
                .config()
                .start
                .as_ref()
                .map(|exe| exe.display().to_string())
                .unwrap_or_default(),
            socket: dirs.map(|dirs| dirs.socket().display().to_string()),
            log: dirs.map(|dirs| dirs.log().display().to_string()),
            started_at: dirs
                .and_then(|dirs| std::fs::metadata(dirs.pidfile()).ok()?.modified().ok())
                .and_then(|at| at.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|since| since.as_millis() as f64),
            host: host_name(),
        }
    }

    /// Asks the host's gateway to restart its daemon, which restores the
    /// sessions; `update` starts the gateway's daemon version instead when
    /// the running one is older. Resolves once the new daemon runs; the
    /// host connection meanwhile closes with `4004` and reconnects.
    pub async fn restart(&self, update: bool) -> Result<(), String> {
        if self.run() == Some(HostRun::User) {
            return Err(USER_RUN_RESTART.into());
        }
        let Some(gateway) = self.gateway.handle() else {
            return Err("the gateway isn't connected".into());
        };
        let previous = self.status();
        self.restarting.store(true, Ordering::SeqCst);
        self.set_status(DaemonStatus::Restarting);
        let params = GatewayHostsRestartParams {
            id: self.host.host.clone(),
            update: update.then_some(true),
        };
        let failure = match call::<Value>(&gateway, method::GATEWAY_HOSTS_RESTART, params).await {
            Ok(_) => return Ok(()),
            Err(failure) => failure,
        };
        self.restarting.store(false, Ordering::SeqCst);
        // Still on the old connection: nothing was restarted.
        if self.handle().is_some() {
            self.replace_status(&DaemonStatus::Restarting, previous);
        }
        Err(failure.to_string())
    }

    /// Tries again at once instead of waiting out the backoff, the gateway
    /// connection included.
    pub fn retry(&self) {
        self.gateway.retry();
        self.retry.notify_waiters();
    }

    async fn supervise(self: Arc<Self>) {
        let mut previous: Option<String> = None;
        let mut backoff = Backoff::new();
        // Until a connection succeeds, a failure is the restart's.
        let mut daemon_restart_failed = false;
        loop {
            match self.connect().await {
                Ok(Connected {
                    generation,
                    handle,
                    mut streams,
                    hello,
                }) => {
                    self.restarting.store(false, Ordering::SeqCst);
                    daemon_restart_failed = false;
                    let instance = hello.daemon.instance.clone();
                    let restarted = previous.as_ref().is_some_and(|last| *last != instance);
                    previous = Some(instance);
                    backoff.reset();
                    *self.handle.lock().unwrap() = Some(handle.clone());
                    *self.hello.lock().unwrap() = Some(hello.clone());
                    self.set_status(connected(hello, restarted));
                    for subscriber in self.subscribers() {
                        subscriber.connected(handle.clone());
                    }
                    let mut gateway = self.gateway.subscribe();
                    loop {
                        let incoming = tokio::select! {
                            incoming = next_incoming(&mut streams) => incoming,
                            // When the gateway connection drops, every host
                            // connection through it drops too.
                            _ = gateway.wait_for(|state| !is_generation(state, generation)) => None,
                        };
                        let Some(incoming) = incoming else { break };
                        for subscriber in self.subscribers() {
                            match &incoming {
                                Incoming::Event(event) => subscriber.event(event.clone()),
                                Incoming::Frame(frame) => subscriber.frame(frame.clone()),
                            }
                        }
                    }
                    handle.close();
                    self.handle.lock().unwrap().take();
                    for subscriber in self.subscribers() {
                        subscriber.disconnected();
                    }
                    // A restart's new instance is expected at once.
                    if streams
                        .closed()
                        .is_some_and(|(code, _)| code == close::DAEMON_RESTART)
                    {
                        self.restarting.store(true, Ordering::SeqCst);
                        self.set_status(DaemonStatus::Restarting);
                    }
                    if self.restarting.load(Ordering::SeqCst) {
                        continue;
                    }
                    self.set_status(DaemonStatus::Connecting);
                    backoff.wait(&self.retry).await;
                }
                // Stays failed while retrying, so the banner doesn't flicker.
                Err(failed) => {
                    daemon_restart_failed |= self.restarting.swap(false, Ordering::SeqCst);
                    self.set_status(DaemonStatus::Failed {
                        message: failed.message,
                        log: failed.log,
                        daemon_restart: daemon_restart_failed,
                        gateway: failed.gateway,
                    });
                    if failed.gateway {
                        self.wait_for_gateway().await;
                    } else {
                        backoff.wait(&self.retry).await;
                    }
                }
            }
        }
    }

    /// While the gateway itself is down its own backoff paces the retries,
    /// so a host doesn't stack a second one on top.
    async fn wait_for_gateway(&self) {
        let mut gateway = self.gateway.subscribe();
        tokio::select! {
            _ = gateway.wait_for(|state| matches!(state, GatewayState::Connected { .. })) => {}
            () = self.retry.notified() => {}
        }
    }

    /// The gateway connection, starting cc's gateway when nothing answers,
    /// then the host connection with its `hello` answered.
    async fn connect(&self) -> Result<Connected, ConnectFailed> {
        let mut gateway = self.gateway.subscribe();
        let state = gateway
            .wait_for(|state| !matches!(state, GatewayState::Connecting))
            .await
            .map(|state| state.clone())
            .unwrap_or(GatewayState::Connecting);
        let generation = match state {
            GatewayState::Connected { generation, .. } => generation,
            GatewayState::Failed { message, log } => {
                return Err(ConnectFailed {
                    message,
                    log,
                    gateway: true,
                });
            }
            GatewayState::Connecting => {
                return Err(ConnectFailed {
                    message: "the gateway connection closed".into(),
                    log: None,
                    gateway: true,
                });
            }
        };
        let (handle, streams, hello) = gateway::open_host(self.gateway.url(), &self.host.host)
            .await
            .map_err(|message| ConnectFailed {
                message,
                log: None,
                gateway: false,
            })?;
        Ok(Connected {
            generation,
            handle,
            streams,
            hello,
        })
    }

    fn subscribers(&self) -> Vec<Arc<dyn Subscriber>> {
        self.subscribers.lock().unwrap().clone()
    }

    /// Sets `status` only while the link is still `expected`.
    fn replace_status(&self, expected: &DaemonStatus, status: DaemonStatus) {
        let mut current = self.status.lock().unwrap();
        if *current == *expected {
            *current = status.clone();
            drop(current);
            (self.on_change)(status);
        }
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

/// The id every gateway gives the machine it runs on.
pub const LOCAL_HOST: &str = "local";

/// The answer to restarting a user-run host's daemon from cc.
pub const USER_RUN_RESTART: &str = "This daemon is run on the host; restart it there";

struct Connected {
    /// The gateway connection the host connection went through.
    generation: u64,
    handle: Handle,
    streams: Streams,
    hello: HelloResult,
}

struct ConnectFailed {
    message: String,
    log: Option<String>,
    gateway: bool,
}

/// The dirs of `instance`'s daemon of `version` on this machine, as a
/// gateway cc starts with `start_env` sees them.
fn local_dirs(instance: &str, version: &str, start_env: &[(String, String)]) -> Option<Dirs> {
    let var = |name: &str| {
        start_env
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.clone())
            .or_else(|| std::env::var(name).ok())
    };
    Some(Layout::from_env(&var).ok()?.dirs(instance, version))
}

fn is_generation(state: &GatewayState, generation: u64) -> bool {
    matches!(state, GatewayState::Connected { generation: current, .. } if *current == generation)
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

fn connected(hello: HelloResult, restarted: bool) -> DaemonStatus {
    DaemonStatus::Connected {
        version: hello.daemon.version,
        instance: hello.daemon.instance,
        restarted,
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
