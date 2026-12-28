//! cc's connection to a host's daemon through a gateway: cc's bundled
//! gateway started on demand, and a test gateway in front of daemons served
//! in-process with stub modules.

mod support;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use bitplane_cc_lib::daemon::{DaemonLink, DaemonStatus, GatewayConfig, HostKey, ModuleStatus};
use bitplane_cc_lib::gateway_link::{GatewayLink, GatewayState};
use bitplane_protocol::RpcError;
use bitplane_protocol::gateway::GatewayHost;
use bitplane_sessiond::env::EnvMap;
use bitplane_sessiond::module::{Availability, BoxFuture, Call, Module};
use bitplane_sessiond::paths::Dirs;
use bitplane_sessiond::server::{Config, ServeError, serve};
use serde_json::Value;
use support::{BUNDLED_GATEWAY, TestGateway};
use tokio::sync::{mpsc, oneshot};
use tokio::task::JoinHandle;

#[tokio::test]
async fn launching_starts_the_bundled_gateway_on_demand() {
    let host = Host::new();
    let (link, mut statuses) = link(host.own_gateway());

    link.start();

    let status = wait_for(&mut statuses, is_connected).await;
    let DaemonStatus::Connected { restarted, .. } = status else {
        unreachable!()
    };
    assert!(!restarted);
    let info = link.info();
    assert_eq!(info.bundled, BUNDLED_GATEWAY);
    assert!(info.gateway_hello.unwrap().contains("\"onDemand\""));
    assert!(info.hello.unwrap().contains("\"protocolVersion\": 1"));
    let pidfile = host.daemon_dirs().pidfile();
    let pid = std::fs::read_to_string(pidfile).unwrap();
    assert_eq!(info.pid, Some(pid.trim().parse().unwrap()));
    assert!(host.state_dir().join("gateway.log").exists());
}

#[tokio::test]
async fn racing_links_start_one_gateway() {
    let host = Host::new();
    let (a, mut a_statuses) = link(host.own_gateway());
    let (b, mut b_statuses) = link(host.own_gateway());

    a.start();
    b.start();
    wait_for(&mut a_statuses, is_connected).await;
    wait_for(&mut b_statuses, is_connected).await;

    let gateway_instance = |link: &DaemonLink| {
        let hello: Value = serde_json::from_str(&link.info().gateway_hello.unwrap()).unwrap();
        hello["gateway"]["instance"].clone()
    };
    assert_eq!(gateway_instance(&a), gateway_instance(&b));
}

#[tokio::test]
async fn something_else_on_the_port_is_an_error_never_a_second_start() {
    let host = Host::new();
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let mut config = host.own_gateway();
    config.url = format!("http://{}", listener.local_addr().unwrap());
    std::thread::spawn(move || {
        use std::io::{Read, Write};
        for mut stream in listener.incoming().map_while(Result::ok) {
            let mut buf = [0; 1024];
            let _ = stream.read(&mut buf);
            let _ = stream.write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nhi");
        }
    });
    let (link, mut statuses) = link(config);

    link.start();

    let status = wait_for(&mut statuses, is_failed).await;
    let DaemonStatus::Failed {
        message, gateway, ..
    } = status
    else {
        unreachable!()
    };
    assert!(gateway);
    assert!(message.contains("not as a bitplane gateway"), "{message}");
    assert!(
        !host.state_dir().join("gateway.log").exists(),
        "nothing was started"
    );
}

#[tokio::test]
async fn a_gateway_that_never_starts_is_a_gateway_error_with_its_log() {
    let host = Host::new();
    let mut config = host.own_gateway();
    config.start = Some(PathBuf::from("/usr/bin/true"));
    let (link, mut statuses) = link(config);

    link.start();

    let status = wait_for(&mut statuses, is_failed).await;
    let DaemonStatus::Failed { gateway, log, .. } = status else {
        unreachable!()
    };
    assert!(gateway);
    assert_eq!(
        log,
        Some(host.state_dir().join("gateway.log").display().to_string())
    );
}

#[tokio::test]
async fn the_link_is_keyed_by_gateway_and_host() {
    let host = Host::new();
    let gateway = host.test_gateway();
    let (link, _) = link(gateway.config());

    assert_eq!(
        link.host(),
        &HostKey {
            gateway: gateway.url.clone(),
            host: "local".into(),
        }
    );
}

#[tokio::test]
async fn a_local_instance_on_a_loopback_gateway_is_on_this_machine() {
    let host = Host::new();
    let gateway = host.test_gateway();
    let _daemon = InProcess::serve(&host.dirs, vec![]).await;
    let (link, mut statuses) = link(gateway.config());
    assert!(!link.is_on_this_machine(), "unknown before the host list");

    link.start();
    wait_for(&mut statuses, is_connected).await;

    assert!(link.is_on_this_machine());
}

#[tokio::test]
async fn an_invalid_config_is_a_gateway_error_with_the_gateways_stderr() {
    let host = Host::new();
    let config_file = host.root.join("home/.bitplane/gateway/config.toml");
    std::fs::create_dir_all(config_file.parent().unwrap()).unwrap();
    std::fs::write(&config_file, "[hosts.local]\ntransport = \"mosh\"\n").unwrap();
    let (link, mut statuses) = link(host.own_gateway());

    link.start();

    let status = wait_for(&mut statuses, is_failed).await;
    let DaemonStatus::Failed {
        message, gateway, ..
    } = status
    else {
        unreachable!()
    };
    assert!(gateway);
    assert!(message.contains("the local gateway exited"), "{message}");
    assert!(message.contains("unsupported transport"), "{message}");
}

#[tokio::test]
async fn every_caller_shares_one_connection() {
    let host = Host::new();
    let gateway = host.test_gateway();
    let _daemon = InProcess::serve(&host.dirs, vec![Arc::new(ConnectionId)]).await;
    let (link, mut statuses) = link(gateway.config());
    link.start();
    wait_for(&mut statuses, is_connected).await;

    let (window_a, window_b) = (link.handle().unwrap(), link.handle().unwrap());
    let (a, b) = tokio::join!(
        window_a.call("conn.id", None),
        window_b.call("conn.id", None)
    );

    assert_eq!(a.unwrap(), b.unwrap());
}

#[tokio::test]
async fn a_restarted_daemon_is_seen_as_a_new_instance() {
    let host = Host::new();
    let gateway = host.test_gateway();
    let first = InProcess::serve(&host.dirs, vec![]).await;
    let (link, mut statuses) = link(gateway.config());
    link.start();
    let before = instance(wait_for(&mut statuses, is_connected).await);

    first.stop().await;
    wait_for(&mut statuses, |s| !is_connected(s)).await;
    let _second = InProcess::serve(&host.dirs, vec![]).await;
    link.retry();
    let status = wait_for(&mut statuses, is_connected).await;

    let DaemonStatus::Connected { restarted, .. } = &status else {
        unreachable!()
    };
    assert!(restarted);
    assert_ne!(instance(status), before);
}

#[tokio::test]
async fn an_unavailable_module_carries_its_reason() {
    let host = Host::new();
    let gateway = host.test_gateway();
    let _daemon = InProcess::serve(&host.dirs, vec![Arc::new(Missing)]).await;
    let (link, mut statuses) = link(gateway.config());
    link.start();

    let status = wait_for(&mut statuses, is_connected).await;

    let DaemonStatus::Connected { modules, .. } = status else {
        unreachable!()
    };
    let hello = link.hello().unwrap();
    assert_eq!(hello.capabilities[0].module, "plane");
    assert_eq!(
        modules,
        vec![ModuleStatus {
            module: "plane".into(),
            available: false,
            reason: Some("bp isn't on your PATH; install bitplane-cli".into()),
        }]
    );
}

#[tokio::test]
async fn a_host_without_a_daemon_fails_with_the_gateways_reason() {
    let host = Host::new();
    let gateway = host.test_gateway();
    let (link, mut statuses) = link(gateway.config());
    link.start();

    let status = wait_for(&mut statuses, is_failed).await;

    let DaemonStatus::Failed {
        message, gateway, ..
    } = status
    else {
        unreachable!()
    };
    assert!(!gateway);
    assert!(
        message.contains("no compatible daemon running"),
        "{message}"
    );
}

#[tokio::test]
async fn a_restart_through_the_gateway_ends_on_a_new_instance() {
    let host = Host::new();
    let gateway = host.test_gateway();
    let first = InProcess::serve(&host.dirs, vec![]).await;
    let (link, mut statuses) = link(gateway.config());
    link.start();
    let before = instance(wait_for(&mut statuses, is_connected).await);

    let restart = tokio::spawn({
        let link = Arc::clone(&link);
        async move { link.restart(false).await }
    });
    assert_eq!(
        wait_for(&mut statuses, |_| true).await,
        DaemonStatus::Restarting
    );
    first.exited().await;
    support::restart_shut_down(&host.root).await;
    let _second = InProcess::serve(&host.dirs, vec![]).await;
    restart.await.unwrap().unwrap();

    let status = wait_for(&mut statuses, is_connected).await;
    assert_ne!(instance(status), before);
}

#[tokio::test]
async fn every_client_follows_a_restart_without_backoff() {
    let host = Host::new();
    let gateway = host.test_gateway();
    let first = InProcess::serve(&host.dirs, vec![]).await;
    let (asking, mut asking_statuses) = link(gateway.config());
    let (other, mut statuses) = link(gateway.config());
    asking.start();
    other.start();
    wait_for(&mut asking_statuses, is_connected).await;
    let before = instance(wait_for(&mut statuses, is_connected).await);

    let restart = tokio::spawn({
        let asking = Arc::clone(&asking);
        async move { asking.restart(true).await }
    });
    assert_eq!(
        wait_for(&mut statuses, |s| !is_connected(s)).await,
        DaemonStatus::Restarting
    );
    first.exited().await;
    support::restart_shut_down(&host.root).await;
    let _second = InProcess::serve(&host.dirs, vec![]).await;
    restart.await.unwrap().unwrap();

    let status = wait_for(&mut statuses, is_connected).await;
    let DaemonStatus::Connected { restarted, .. } = &status else {
        unreachable!()
    };
    assert!(restarted);
    assert_ne!(instance(status), before);
}

#[tokio::test]
async fn a_refused_restart_fails_with_the_gateways_error_and_reconnects() {
    let host = Host::new();
    let gateway = host.test_gateway();
    let _daemon = Fake::serve(&host.dirs, Shutdown::Refuse);
    let (link, mut statuses) = link(gateway.config());
    link.start();
    wait_for(&mut statuses, is_connected).await;

    let error = link.restart(false).await.unwrap_err();

    assert!(error.contains("shutdown failed"), "{error}");
    let status = wait_for(&mut statuses, is_connected).await;
    assert_eq!(instance(status), "same", "the daemon keeps running");
}

#[tokio::test]
async fn an_on_demand_local_gateway_of_another_version_is_replaced() {
    let host = Host::new();
    let mut found = TestGateway::start_on_demand(&host.root, &host.address());
    let _daemon = InProcess::serve(&host.dirs, vec![]).await;
    let (link, mut statuses) = link(host.own_gateway_reporting("9.9.9"));

    link.start();

    wait_for(&mut statuses, is_connected).await;
    let exited = tokio::time::timeout(Duration::from_secs(10), async {
        while found.child.try_wait().unwrap().is_none() {
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    })
    .await;
    assert!(exited.is_ok(), "the gateway cc found was not shut down");
    assert!(link.info().gateway_hello.unwrap().contains("\"onDemand\""));
    found.stop();
}

#[tokio::test]
async fn an_explicit_local_gateway_is_never_replaced() {
    let host = Host::new();
    let mut found = TestGateway::start_with(&host.root, None, &host.address());
    let _daemon = InProcess::serve(&host.dirs, vec![]).await;
    let (link, mut statuses) = link(host.own_gateway_reporting("9.9.9"));

    link.start();

    wait_for(&mut statuses, is_connected).await;
    assert!(found.child.try_wait().unwrap().is_none());
    assert!(link.info().gateway_hello.unwrap().contains("\"explicit\""));
}

#[tokio::test]
async fn a_saved_host_icon_is_pending_until_cc_restarts_its_gateway() {
    let host = Host::new();
    let _daemon = InProcess::serve(&host.dirs, vec![]).await;
    let gateway = GatewayLink::new(host.own_gateway());
    let mut states = gateway.subscribe();
    gateway.start();
    let first = connected(&mut states, |_, _| true).await;

    gateway
        .set_host_icon("local", Some("bug".into()))
        .await
        .unwrap();

    connected(&mut states, |hosts, pending| {
        pending == Some(true)
            && hosts[0].icon.is_none()
            && hosts[0].saved_icon.as_deref() == Some("bug")
    })
    .await;
    gateway.restart().await.unwrap();
    let restarted = connected(&mut states, |hosts, pending| {
        pending == Some(false)
            && hosts[0].icon.as_deref() == Some("bug")
            && hosts[0].saved_icon.is_none()
    })
    .await;
    assert_ne!(restarted, first, "a new gateway instance");
    gateway.stop();
}

/// The gateway instance once `matches` holds for its host list and pending restart.
async fn connected(
    states: &mut tokio::sync::watch::Receiver<GatewayState>,
    matches: impl Fn(&[GatewayHost], Option<bool>) -> bool,
) -> String {
    let state = tokio::time::timeout(
        Duration::from_secs(20),
        states.wait_for(|state| {
            matches!(state, GatewayState::Connected { hosts, pending_restart, .. } if matches(hosts, *pending_restart))
        }),
    )
    .await
    .expect("the gateway never got there")
    .unwrap()
    .clone();
    match state {
        GatewayState::Connected { hello, .. } => hello.gateway.instance,
        _ => unreachable!(),
    }
}

fn link(config: GatewayConfig) -> (Arc<DaemonLink>, mpsc::UnboundedReceiver<DaemonStatus>) {
    let (tx, rx) = mpsc::unbounded_channel();
    let link = DaemonLink::new(
        config,
        Arc::new(move |status| {
            let _ = tx.send(status);
        }),
    );
    (link, rx)
}

async fn wait_for(
    statuses: &mut mpsc::UnboundedReceiver<DaemonStatus>,
    matches: impl Fn(&DaemonStatus) -> bool,
) -> DaemonStatus {
    let deadline = Instant::now() + Duration::from_secs(20);
    loop {
        let left = deadline.saturating_duration_since(Instant::now());
        let status = tokio::time::timeout(left, statuses.recv())
            .await
            .expect("timed out waiting for a daemon status")
            .expect("the link stopped");
        if matches(&status) {
            return status;
        }
    }
}

fn is_connected(status: &DaemonStatus) -> bool {
    matches!(status, DaemonStatus::Connected { .. })
}

fn is_failed(status: &DaemonStatus) -> bool {
    matches!(status, DaemonStatus::Failed { .. })
}

fn instance(status: DaemonStatus) -> String {
    match status {
        DaemonStatus::Connected { instance, .. } => instance,
        other => panic!("not connected: {other:?}"),
    }
}

/// A host's directories in a short temp dir (macOS caps socket paths at 104
/// bytes) and a free port for its gateway. What a test's gateway and daemon
/// leave running is stopped when it ends.
struct Host {
    dirs: Dirs,
    root: PathBuf,
    port: u16,
    _root: tempfile::TempDir,
}

impl Host {
    fn new() -> Self {
        let root = tempfile::Builder::new()
            .prefix("cc")
            .tempdir_in("/tmp")
            .unwrap();
        let path = root.path().to_path_buf();
        let dirs = support::daemon_dirs(&path);
        let port = std::net::TcpListener::bind("127.0.0.1:0")
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        Self {
            dirs,
            root: path,
            port,
            _root: root,
        }
    }

    fn address(&self) -> String {
        format!("127.0.0.1:{}", self.port)
    }

    fn state_dir(&self) -> PathBuf {
        self.root.join("home/.bitplane/gateway/state")
    }

    /// cc's own gateway on this host's port, started from the bundle with
    /// this host's dirs.
    fn own_gateway(&self) -> GatewayConfig {
        GatewayConfig {
            url: format!("http://{}", self.address()),
            start: Some(PathBuf::from(BUNDLED_GATEWAY)),
            state_dir: self.state_dir(),
            start_env: support::env(&self.root),
        }
    }

    /// [`Host::own_gateway`], with a bundle whose `--version` reports
    /// `version`.
    fn own_gateway_reporting(&self, version: &str) -> GatewayConfig {
        use std::os::unix::fs::PermissionsExt;
        let bundle = self.root.join("bpg-server-other");
        std::fs::write(
            &bundle,
            format!(
                "#!/bin/sh\n[ \"$1\" = --version ] && {{ echo 'bpg-server {version}'; exit 0; }}\nexec '{BUNDLED_GATEWAY}' \"$@\"\n"
            ),
        )
        .unwrap();
        std::fs::set_permissions(&bundle, std::fs::Permissions::from_mode(0o755)).unwrap();
        GatewayConfig {
            start: Some(bundle),
            ..self.own_gateway()
        }
    }

    /// A gateway the test runs, in front of the test's own daemon.
    fn test_gateway(&self) -> TestGateway {
        TestGateway::start(&self.root)
    }

    /// The dirs of the daemon the bundled gateway starts.
    fn daemon_dirs(&self) -> Dirs {
        support::daemon_dirs(&self.root)
    }
}

impl Drop for Host {
    fn drop(&mut self) {
        let _ = std::process::Command::new("pkill")
            .args([
                "-f",
                "--",
                &format!("--listen {} --on-demand", self.address()),
            ])
            .status();
        let pidfile = self.daemon_dirs().pidfile();
        if bitplane_sessiond::pidfile::is_held(&pidfile)
            && let Some(pid) = bitplane_sessiond::pidfile::read_pid(&pidfile)
            && pid.as_raw_nonzero().get() != std::process::id() as i32
        {
            let _ = sigterm(pid.as_raw_nonzero().get());
            let deadline = Instant::now() + Duration::from_secs(3);
            while bitplane_sessiond::pidfile::is_held(&pidfile) && Instant::now() < deadline {
                std::thread::sleep(Duration::from_millis(10));
            }
        }
    }
}

fn sigterm(pid: i32) -> i32 {
    // SAFETY: kill has no memory-safety preconditions.
    unsafe { libc::kill(pid, libc::SIGTERM) }
}

struct InProcess {
    stop: oneshot::Sender<()>,
    task: JoinHandle<Result<(), ServeError>>,
}

impl InProcess {
    async fn serve(dirs: &Dirs, modules: Vec<Arc<dyn Module>>) -> Self {
        let (stop, stopped) = oneshot::channel::<()>();
        let config = Config {
            dirs: dirs.clone(),
            listener: None,
            // SAFETY: getuid has no preconditions.
            peer_uid: unsafe { libc::getuid() },
            modules,
            env: Some(EnvMap::new()),
            settings: dirs.state.join("settings.toml"),
            home: dirs.state.join("home"),
            on_ready: None,
        };
        let task = tokio::spawn(serve(config, async move {
            let _ = stopped.await;
        }));
        let socket: PathBuf = dirs.socket();
        while !socket.exists() {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        Self { stop, task }
    }

    async fn stop(self) {
        let _ = self.stop.send(());
        self.task.await.unwrap().unwrap();
    }

    /// Until it exits on its own, as `daemon.shutdown` makes it.
    async fn exited(self) {
        tokio::time::timeout(Duration::from_secs(15), self.task)
            .await
            .expect("the daemon never exited")
            .unwrap()
            .unwrap();
    }
}

/// How a [`Fake`] daemon answers `daemon.shutdown`.
#[derive(Clone, Copy)]
enum Shutdown {
    /// An error reply; it keeps running.
    Refuse,
}

/// A daemon that only speaks `hello` and `daemon.shutdown`, always as the
/// same instance.
struct Fake {
    task: JoinHandle<()>,
}

impl Fake {
    fn serve(dirs: &Dirs, shutdown: Shutdown) -> Self {
        std::fs::create_dir_all(&dirs.runtime).unwrap();
        let listener = tokio::net::UnixListener::bind(dirs.socket()).unwrap();
        let task = tokio::spawn(async move {
            while let Ok((stream, _)) = listener.accept().await {
                tokio::spawn(fake_connection(stream, shutdown));
            }
        });
        Self { task }
    }
}

impl Drop for Fake {
    fn drop(&mut self) {
        self.task.abort();
    }
}

async fn fake_connection(mut stream: tokio::net::UnixStream, shutdown: Shutdown) {
    use bitplane_protocol::{Frame, Message, Response, decode_envelope};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let mut buf = Vec::new();
    loop {
        while let Ok(Some((frame, used))) = decode_envelope(&buf) {
            buf.drain(..used);
            let Frame::Json(bytes) = frame else { continue };
            let Ok(Message::Request(request)) = serde_json::from_slice(&bytes) else {
                continue;
            };
            let reply = match (request.method.as_str(), shutdown) {
                ("hello", _) => Response::ok(
                    request.id,
                    serde_json::json!({
                        "protocolVersion": 1,
                        "daemon": { "name": "fake", "version": "0.0.0", "instance": "same" },
                        "capabilities": [],
                    }),
                ),
                ("daemon.shutdown", Shutdown::Refuse) => Response::err(
                    Some(request.id),
                    RpcError::new(RpcError::INTERNAL_ERROR, "busy saving"),
                ),
                (method, _) => Response::err(
                    Some(request.id),
                    RpcError::new(RpcError::METHOD_NOT_FOUND, method),
                ),
            };
            let bytes = serde_json::to_vec(&Message::Response(reply)).unwrap();
            if stream
                .write_all(&Frame::Json(bytes).encode_envelope())
                .await
                .is_err()
            {
                return;
            }
        }
        match stream.read_buf(&mut buf).await {
            Ok(0) | Err(_) => return,
            Ok(_) => {}
        }
    }
}

/// `conn.id` answers with the id of the connection it was called on.
struct ConnectionId;

impl Module for ConnectionId {
    fn namespace(&self) -> &'static str {
        "conn"
    }

    fn probe(&self, _env: &EnvMap) -> Availability {
        Availability::Available { info: None }
    }

    fn handle(&self, call: Call) -> BoxFuture<'_, Result<Value, RpcError>> {
        Box::pin(async move { Ok(Value::from(call.connection.id)) })
    }
}

/// A module whose tool is missing, as `plane` is without `bp`.
struct Missing;

impl Module for Missing {
    fn namespace(&self) -> &'static str {
        "plane"
    }

    fn probe(&self, _env: &EnvMap) -> Availability {
        Availability::Unavailable {
            reason: "bp isn't on your PATH; install bitplane-cli".into(),
        }
    }

    fn handle(&self, call: Call) -> BoxFuture<'_, Result<Value, RpcError>> {
        Box::pin(async move { Err(RpcError::new(RpcError::METHOD_NOT_FOUND, call.method)) })
    }
}
