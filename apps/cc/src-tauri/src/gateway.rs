//! cc's side of a gateway: the gateway connection (`/ws`) and host
//! connections (`/ws/hosts/<id>`). A host connection carries the daemon
//! protocol as WebSocket text (JSON-RPC) and binary (`kind · body`) messages.

use std::collections::HashMap;
use std::os::unix::fs::OpenOptionsExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use bitplane_protocol::gateway::{GatewayHelloParams, GatewayHelloResult, GatewayHosts};
use bitplane_protocol::{
    ClientInfo, Frame, HelloParams, HelloResult, Id, MIN_PROTOCOL_VERSION, Message, Notification,
    PROTOCOL_VERSION, Request, Response, RpcError, method, rpc::Outcome,
};
use futures_util::{SinkExt, StreamExt};
use serde_json::Value;
use tokio::sync::{mpsc, oneshot};
use tokio_tungstenite::tungstenite::{self, Message as WsMessage};

use crate::daemon::GatewayConfig;

/// cc's own local gateway, unless the user points it at another loopback
/// port.
pub const LOCAL_GATEWAY_URL: &str = "http://127.0.0.1:7420";
/// A gateway URL that cc uses instead of starting its own.
pub const EXPLICIT_GATEWAY_ENV: &str = "BITPLANE_CC_GATEWAY";
/// How long an on-demand gateway cc started may take to answer.
pub const START_TIMEOUT: Duration = Duration::from_secs(5);
/// Keeps a silent drop from looking alive: the peer answers each ping.
const PING_INTERVAL: Duration = Duration::from_secs(15);
/// A connection that received nothing for this long has dropped.
const SILENCE_LIMIT: Duration = Duration::from_secs(45);

/// `None` once the connection is gone, so later requests fail at once.
type Pending = Arc<Mutex<Option<HashMap<Id, oneshot::Sender<Response>>>>>;

/// The sending half of a connection: cheap to clone, so many tasks can call
/// over one connection.
#[derive(Clone)]
pub struct Handle {
    outgoing: mpsc::UnboundedSender<WsMessage>,
    pending: Pending,
    next_id: Arc<AtomicI64>,
}

/// The receiving half. Both streams end when the connection drops; the
/// server's close frame, if any, is in [`Streams::closed`].
pub struct Streams {
    events: mpsc::UnboundedReceiver<Notification>,
    frames: mpsc::UnboundedReceiver<Frame>,
    close: Arc<Mutex<Option<(u16, String)>>>,
}

#[derive(Debug)]
pub enum ClientError {
    Rpc(RpcError),
    /// The connection closed before the reply.
    Closed,
    Decode(serde_json::Error),
}

#[derive(Debug)]
pub enum ConnectError {
    /// Nothing listens there.
    Refused,
    /// Something answered, but not as a gateway.
    NotAGateway(String),
    /// The gateway refused this connection; for a host connection, the
    /// close reason names the host's error.
    Refusal(String),
    Other(String),
}

/// A live gateway connection: its `gateway.hello` reply, and the stream
/// that ends when it drops.
pub struct GatewayConnection {
    pub handle: Handle,
    pub streams: Streams,
    pub hello: GatewayHelloResult,
    /// The host list when the connection opened; changes follow as
    /// `gateway.hosts.changed` events.
    pub hosts: GatewayHosts,
}

/// Whether the gateway's URL names this machine: `127.0.0.1`, `::1` or
/// `localhost`.
pub fn is_loopback(gateway: &str) -> bool {
    let address = listen_address(gateway);
    let host = match address.strip_prefix('[') {
        Some(rest) => rest.split(']').next().unwrap_or_default(),
        None => address
            .rsplit_once(':')
            .map_or(address.as_str(), |(host, _)| host),
    };
    matches!(host, "127.0.0.1" | "::1" | "localhost")
}

/// The gateway's `ws://` URL for `path`, from its `http://` URL.
pub fn ws_url(gateway: &str, path: &str) -> String {
    let base = gateway.trim_end_matches('/');
    let base = base
        .strip_prefix("http://")
        .map(|rest| format!("ws://{rest}"))
        .or_else(|| {
            base.strip_prefix("https://")
                .map(|rest| format!("wss://{rest}"))
        })
        .unwrap_or_else(|| base.to_string());
    format!("{base}{path}")
}

/// `host:port` of an `http://` URL, for `bpg-server --listen`.
pub fn listen_address(gateway: &str) -> String {
    let rest = gateway.split_once("://").map_or(gateway, |(_, rest)| rest);
    rest.split('/').next().unwrap_or(rest).to_string()
}

/// Opens the gateway connection and says `gateway.hello`.
pub async fn open_gateway(gateway: &str) -> Result<GatewayConnection, ConnectError> {
    let (handle, streams) =
        connect(&ws_url(gateway, "/ws"))
            .await
            .map_err(|error| match error {
                // A gateway always upgrades `/ws` for a request without `Origin`.
                ConnectError::Refusal(why) => not_a_gateway(gateway, &why),
                error => error,
            })?;
    let params = serde_json::to_value(GatewayHelloParams {
        protocol_version: PROTOCOL_VERSION,
        min_protocol_version: MIN_PROTOCOL_VERSION,
        client: client_info(),
    })
    .expect("protocol types serialize");
    let reply = tokio::time::timeout(
        START_TIMEOUT,
        handle.call(method::GATEWAY_HELLO, Some(params)),
    )
    .await
    .map_err(|_| not_a_gateway(gateway, "it never answered gateway.hello"))?;
    let hello = match reply {
        Ok(value) => serde_json::from_value(value)
            .map_err(|error| not_a_gateway(gateway, &error.to_string()))?,
        Err(ClientError::Rpc(error)) => {
            return Err(ConnectError::Refusal(format!(
                "the gateway at {gateway} refused cc: {}",
                error.message
            )));
        }
        Err(_) => return Err(not_a_gateway(gateway, "it closed the connection")),
    };
    let hosts = match handle.call(method::GATEWAY_HOSTS_WATCH, None).await {
        Ok(value) => serde_json::from_value(value)
            .map_err(|error| not_a_gateway(gateway, &error.to_string()))?,
        Err(error) => {
            return Err(ConnectError::Refusal(format!(
                "the gateway at {gateway} didn't list its hosts: {error}"
            )));
        }
    };
    Ok(GatewayConnection {
        handle,
        streams,
        hello,
        hosts,
    })
}

/// Opens the gateway connection, starting `exe` (cc's bundled `bpg-server`)
/// in on-demand mode when nothing listens. Something answering that isn't a
/// gateway is an error, never a second start. With the connection, whether
/// this call started the gateway. On failure, why and the started gateway's
/// log.
pub async fn open_or_start_gateway(
    config: &GatewayConfig,
) -> Result<(GatewayConnection, bool), (String, Option<PathBuf>)> {
    let gateway = config.url.as_str();
    let state_dir = config.state_dir.as_path();
    match open_gateway(gateway).await {
        Err(ConnectError::Refused) => {}
        other => {
            return other
                .map(|connection| (connection, false))
                .map_err(|error| (error.to_string(), None));
        }
    }
    let Some(exe) = config.start.as_deref() else {
        return Err((format!("no gateway is running at {gateway}"), None));
    };
    let log = state_dir.join("gateway.log");
    let _lock = start_lock(state_dir).await.map_err(|error| {
        (
            format!("couldn't take the gateway start lock: {error}"),
            None,
        )
    })?;
    // Whoever held the lock may have started one.
    match open_gateway(gateway).await {
        Err(ConnectError::Refused) => {}
        other => {
            return other
                .map(|connection| (connection, false))
                .map_err(|error| (error.to_string(), None));
        }
    }
    let logged_before = std::fs::metadata(&log).map_or(0, |meta| meta.len());
    let exited = spawn_detached(exe, &listen_address(gateway), &log, &config.start_env).map_err(
        |error| {
            (
                format!("couldn't start the local gateway: {error}"),
                Some(log.clone()),
            )
        },
    )?;
    let deadline = Instant::now() + START_TIMEOUT;
    let mut delay = Duration::from_millis(20);
    loop {
        tokio::time::sleep(delay).await;
        match open_gateway(gateway).await {
            Ok(connection) => return Ok((connection, true)),
            Err(ConnectError::Refused) if exited.get().is_some() => {
                return Err((
                    format!(
                        "the local gateway exited: {}",
                        log_since(&log, logged_before)
                    ),
                    Some(log),
                ));
            }
            Err(ConnectError::Refused) if Instant::now() < deadline => {}
            Err(ConnectError::Refused) => {
                return Err((
                    format!(
                        "the local gateway didn't answer within {}s",
                        START_TIMEOUT.as_secs()
                    ),
                    Some(log),
                ));
            }
            Err(error) => return Err((error.to_string(), Some(log))),
        }
        delay = (delay * 2).min(Duration::from_millis(200));
    }
}

/// The version `exe --version` reports: `bpg-server <version>`.
pub async fn bundled_version(exe: &Path) -> Option<String> {
    let output = tokio::process::Command::new(exe)
        .arg("--version")
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .output()
        .await
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8(output.stdout).ok()?;
    Some(text.split_whitespace().last()?.to_string())
}

/// Asks an on-demand gateway to exit and waits until nothing answers at
/// `gateway`.
pub async fn shut_down_gateway(handle: &Handle, gateway: &str) -> Result<(), String> {
    handle
        .call(method::GATEWAY_SHUTDOWN, None)
        .await
        .map_err(|error| error.to_string())?;
    handle.close();
    let deadline = Instant::now() + START_TIMEOUT;
    while !matches!(open_gateway(gateway).await, Err(ConnectError::Refused)) {
        if Instant::now() >= deadline {
            return Err(format!("the gateway at {gateway} kept running"));
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    Ok(())
}

/// Opens a host connection and says the daemon `hello` through it.
pub async fn open_host(
    gateway: &str,
    host: &str,
) -> Result<(Handle, Streams, HelloResult), String> {
    let (handle, mut streams) = connect(&ws_url(gateway, &format!("/ws/hosts/{host}")))
        .await
        .map_err(|error| error.to_string())?;
    match handle.hello().await {
        Ok(hello) => Ok((handle, streams, hello)),
        Err(ClientError::Closed) => {
            // The close frame lands just after the pending replies fail.
            while streams.next_event().await.is_some() {}
            Err(match streams.closed() {
                Some((_, reason)) if !reason.is_empty() => reason,
                _ => format!("the connection to {host} closed"),
            })
        }
        Err(error) => Err(format!("the daemon on {host} refused cc: {error}")),
    }
}

/// A WebSocket connection with its reader and writer running.
pub async fn connect(url: &str) -> Result<(Handle, Streams), ConnectError> {
    let (ws, _) = tokio_tungstenite::connect_async(url)
        .await
        .map_err(|error| ConnectError::from_ws(url, error))?;
    let (sink, stream) = ws.split();
    let (outgoing, to_write) = mpsc::unbounded_channel();
    let (events_tx, events) = mpsc::unbounded_channel();
    let (frames_tx, frames) = mpsc::unbounded_channel();
    let pending = Pending::new(Mutex::new(Some(HashMap::new())));
    let close = Arc::new(Mutex::new(None));
    tokio::spawn(write_messages(sink, to_write));
    tokio::spawn(read_messages(
        stream,
        pending.clone(),
        events_tx,
        frames_tx,
        close.clone(),
    ));
    Ok((
        Handle {
            outgoing,
            pending,
            next_id: Arc::new(AtomicI64::new(1)),
        },
        Streams {
            events,
            frames,
            close,
        },
    ))
}

impl Handle {
    pub async fn hello(&self) -> Result<HelloResult, ClientError> {
        let params = HelloParams {
            protocol_version: PROTOCOL_VERSION,
            min_protocol_version: MIN_PROTOCOL_VERSION,
            client: client_info(),
        };
        let result = self
            .call(method::HELLO, Some(serde_json::to_value(params).unwrap()))
            .await?;
        serde_json::from_value(result).map_err(ClientError::Decode)
    }

    pub async fn call(&self, method: &str, params: Option<Value>) -> Result<Value, ClientError> {
        let id = Id::Number(self.next_id.fetch_add(1, Ordering::Relaxed));
        let (tx, rx) = oneshot::channel();
        match self.pending.lock().unwrap().as_mut() {
            Some(pending) => pending.insert(id.clone(), tx),
            None => return Err(ClientError::Closed),
        };
        self.send_json(&Request::new(id, method, params));
        let response = rx.await.map_err(|_| ClientError::Closed)?;
        match response.outcome {
            Outcome::Result(value) => Ok(value),
            Outcome::Error(error) => Err(ClientError::Rpc(error)),
        }
    }

    pub fn notify(&self, method: &str, params: Option<Value>) {
        self.send_json(&Notification::new(method, params));
    }

    pub fn send_frame(&self, frame: Frame) {
        let message = match frame {
            Frame::Json(bytes) => match String::from_utf8(bytes) {
                Ok(text) => WsMessage::text(text),
                Err(_) => return,
            },
            frame => WsMessage::binary(frame.encode()),
        };
        let _ = self.outgoing.send(message);
    }

    /// Closes the connection; calls still waiting fail with
    /// [`ClientError::Closed`] at once, and the streams then end.
    pub fn close(&self) {
        self.pending.lock().unwrap().take();
        let _ = self.outgoing.send(WsMessage::Close(None));
    }

    fn send_json(&self, message: &impl serde::Serialize) {
        let text = serde_json::to_string(message).expect("protocol messages serialize");
        let _ = self.outgoing.send(WsMessage::text(text));
    }
}

impl Streams {
    pub async fn next_event(&mut self) -> Option<Notification> {
        self.events.recv().await
    }

    pub async fn next_frame(&mut self) -> Option<Frame> {
        self.frames.recv().await
    }

    /// The server's close code and reason, once the connection ended.
    pub fn closed(&self) -> Option<(u16, String)> {
        self.close.lock().unwrap().clone()
    }
}

fn client_info() -> ClientInfo {
    ClientInfo {
        name: crate::daemon::CLIENT_NAME.into(),
        version: env!("CARGO_PKG_VERSION").into(),
    }
}

fn not_a_gateway(gateway: &str, why: &str) -> ConnectError {
    ConnectError::NotAGateway(format!(
        "something at {gateway} answers, but not as a bitplane gateway ({why})"
    ))
}

/// The start lock in the gateway's state dir: one starter at a time.
async fn start_lock(state_dir: &Path) -> std::io::Result<std::fs::File> {
    std::fs::create_dir_all(state_dir)?;
    let file = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .mode(0o600)
        .open(state_dir.join("start.lock"))?;
    tokio::task::spawn_blocking(move || {
        use std::os::fd::AsRawFd;
        // SAFETY: flock on an fd this closure owns; blocks until it's free.
        if unsafe { libc::flock(file.as_raw_fd(), libc::LOCK_EX) } != 0 {
            return Err(std::io::Error::last_os_error());
        }
        Ok(file)
    })
    .await
    .expect("the lock task never panics")
}

/// `bpg-server --listen <address> --on-demand` in its own session, output
/// to `log`.
fn spawn_detached(
    exe: &Path,
    address: &str,
    log: &Path,
    env: &[(String, String)],
) -> std::io::Result<Arc<std::sync::OnceLock<std::process::ExitStatus>>> {
    let log = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .mode(0o600)
        .open(log)?;
    let mut command = std::process::Command::new(exe);
    command
        .args(["--listen", address, "--on-demand"])
        .envs(env.iter().map(|(key, value)| (key, value)))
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
    let exited = Arc::new(std::sync::OnceLock::new());
    let set = exited.clone();
    // Reaps the gateway if it exits while cc still runs.
    std::thread::spawn(move || {
        if let Ok(status) = child.wait() {
            let _ = set.set(status);
        }
    });
    Ok(exited)
}

/// What a started gateway wrote to `log` past `offset`: its stderr, e.g.
/// why its `config.toml` is invalid.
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

async fn write_messages(
    mut sink: futures_util::stream::SplitSink<
        tokio_tungstenite::WebSocketStream<
            tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
        >,
        WsMessage,
    >,
    mut outgoing: mpsc::UnboundedReceiver<WsMessage>,
) {
    let mut ping = tokio::time::interval(PING_INTERVAL);
    ping.tick().await;
    loop {
        let message = tokio::select! {
            message = outgoing.recv() => match message {
                Some(message) => message,
                None => break,
            },
            _ = ping.tick() => WsMessage::Ping(Vec::new().into()),
        };
        let closing = matches!(message, WsMessage::Close(_));
        if sink.send(message).await.is_err() || closing {
            break;
        }
    }
    let _ = sink.close().await;
}

async fn read_messages(
    mut stream: futures_util::stream::SplitStream<
        tokio_tungstenite::WebSocketStream<
            tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>,
        >,
    >,
    pending: Pending,
    events: mpsc::UnboundedSender<Notification>,
    frames: mpsc::UnboundedSender<Frame>,
    close: Arc<Mutex<Option<(u16, String)>>>,
) {
    while let Ok(Some(Ok(message))) = tokio::time::timeout(SILENCE_LIMIT, stream.next()).await {
        match message {
            WsMessage::Text(text) => match serde_json::from_str::<Message>(&text) {
                Ok(Message::Response(response)) => {
                    let waiter = response
                        .id
                        .as_ref()
                        .and_then(|id| pending.lock().unwrap().as_mut()?.remove(id));
                    if let Some(waiter) = waiter {
                        let _ = waiter.send(response);
                    }
                }
                Ok(Message::Notification(event)) => {
                    let _ = events.send(event);
                }
                Ok(Message::Request(_)) | Err(_) => {}
            },
            WsMessage::Binary(bytes) => {
                if let Ok(frame) = Frame::decode(&bytes) {
                    let _ = frames.send(frame);
                }
            }
            WsMessage::Close(frame) => {
                *close.lock().unwrap() =
                    frame.map(|frame| (u16::from(frame.code), frame.reason.to_string()));
                break;
            }
            _ => {}
        }
    }
    // Dropping the senders wakes every waiter with `Closed`.
    pending.lock().unwrap().take();
}

impl ConnectError {
    fn from_ws(url: &str, error: tungstenite::Error) -> Self {
        match error {
            tungstenite::Error::Io(error)
                if matches!(
                    error.kind(),
                    std::io::ErrorKind::ConnectionRefused | std::io::ErrorKind::NotFound
                ) =>
            {
                ConnectError::Refused
            }
            tungstenite::Error::Http(response) => {
                let status = response.status();
                let body = response
                    .body()
                    .as_ref()
                    .map(|body| String::from_utf8_lossy(body).trim().to_string())
                    .filter(|body| !body.is_empty());
                ConnectError::Refusal(match body {
                    Some(body) => format!("{url}: {status}: {body}"),
                    None => format!("{url}: {status}"),
                })
            }
            tungstenite::Error::Protocol(_) | tungstenite::Error::HttpFormat(_) => {
                ConnectError::NotAGateway(format!(
                    "something at {url} answers, but not as a bitplane gateway ({error})"
                ))
            }
            error => ConnectError::Other(format!("{url}: {error}")),
        }
    }
}

impl std::fmt::Display for ConnectError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ConnectError::Refused => f.write_str("nothing is listening"),
            ConnectError::NotAGateway(message)
            | ConnectError::Refusal(message)
            | ConnectError::Other(message) => f.write_str(message),
        }
    }
}

impl std::fmt::Display for ClientError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ClientError::Rpc(error) => match &error.data {
                Some(data) => write!(f, "{:?}: {}", data.code, error.message),
                None => write!(f, "{} ({})", error.message, error.code),
            },
            ClientError::Closed => write!(f, "the connection closed"),
            ClientError::Decode(error) => write!(f, "unexpected reply: {error}"),
        }
    }
}

impl std::error::Error for ClientError {}

#[cfg(test)]
mod tests {
    use super::is_loopback;

    #[test]
    fn only_loopback_urls_name_this_machine() {
        for url in [
            "http://127.0.0.1:7420",
            "http://localhost:7420",
            "http://[::1]:7420",
            "http://127.0.0.1",
        ] {
            assert!(is_loopback(url), "{url}");
        }
        for url in [
            "http://10.0.0.2:7420",
            "http://box.local:7420",
            "http://127.0.0.2:7420",
        ] {
            assert!(!is_loopback(url), "{url}");
        }
    }
}
