//! cc's connection to bitplane-sessiond, against the bundled daemon binary
//! and against a daemon served in-process with stub modules.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use bitplane_cc_lib::daemon::{DaemonLink, DaemonStatus, ModuleStatus, PendingUpdate};
use bitplane_protocol::RpcError;
use bitplane_sessiond::env::EnvMap;
use bitplane_sessiond::module::{Availability, BoxFuture, Call, Module};
use bitplane_sessiond::paths::Dirs;
use bitplane_sessiond::pidfile::Pidfile;
use bitplane_sessiond::server::{Config, ServeError, serve};
use serde_json::Value;
use tokio::sync::{mpsc, oneshot};
use tokio::task::JoinHandle;

const BUNDLED: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/binaries/bitplane-sessiond-",
    env!("CC_TARGET_TRIPLE")
);

#[tokio::test]
async fn launching_starts_the_bundled_daemon() {
    let host = Host::new();
    let (link, mut statuses) = link(&host, Path::new(BUNDLED));

    link.start();

    let status = wait_for(&mut statuses, |s| {
        matches!(s, DaemonStatus::Connected { .. })
    })
    .await;
    let DaemonStatus::Connected { restarted, .. } = status else {
        unreachable!()
    };
    assert!(!restarted);
    let info = link.info();
    let pid = std::fs::read_to_string(host.dirs.pidfile()).unwrap();
    assert_eq!(info.pid, Some(pid.trim().parse().unwrap()));
    let executable = std::fs::canonicalize(info.executable.unwrap()).unwrap();
    assert_eq!(executable, std::fs::canonicalize(BUNDLED).unwrap());
    assert!(info.hello.unwrap().contains("\"protocolVersion\": 1"));
}

#[tokio::test]
async fn every_caller_shares_one_connection() {
    let host = Host::new();
    let _daemon = InProcess::serve(&host.dirs, vec![Arc::new(ConnectionId)]).await;
    let (link, mut statuses) = link(&host, no_daemon_exe());
    link.start();
    wait_for(&mut statuses, |s| {
        matches!(s, DaemonStatus::Connected { .. })
    })
    .await;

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
    let first = InProcess::serve(&host.dirs, vec![]).await;
    let (link, mut statuses) = link(&host, no_daemon_exe());
    link.start();
    let before = instance(wait_for(&mut statuses, is_connected).await);

    first.stop().await;
    wait_for(&mut statuses, |s| matches!(s, DaemonStatus::Connecting)).await;
    let _second = InProcess::serve(&host.dirs, vec![]).await;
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
    let _daemon = InProcess::serve(&host.dirs, vec![Arc::new(Missing)]).await;
    let (link, mut statuses) = link(&host, no_daemon_exe());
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
async fn a_daemon_that_never_answers_fails_with_its_log() {
    let host = Host::new();
    let (link, mut statuses) = link(&host, no_daemon_exe());
    link.start();

    let status = wait_for(&mut statuses, |s| matches!(s, DaemonStatus::Failed { .. })).await;

    let DaemonStatus::Failed { log, .. } = status else {
        unreachable!()
    };
    assert_eq!(log, Some(host.dirs.log().display().to_string()));
}

#[tokio::test]
async fn another_build_with_nothing_busy_is_handed_over() {
    let host = Host::new();
    let first = InProcess::serve(&host.dirs, vec![Arc::new(Sessions { busy: false })]).await;
    let (link, mut statuses) = link(&host, no_daemon_exe());
    link.ships("another build".into());
    link.start();

    first.exited().await;
    wait_for(&mut statuses, |s| matches!(s, DaemonStatus::Failed { .. })).await;

    let _second = InProcess::serve(&host.dirs, vec![Arc::new(Sessions { busy: false })]).await;
    let status = wait_for(&mut statuses, is_connected).await;
    assert_eq!(update(status), None, "hands over once per run");
}

#[tokio::test]
async fn busy_sessions_keep_the_old_build_until_the_update_is_confirmed() {
    let host = Host::new();
    let first = InProcess::serve(&host.dirs, vec![Arc::new(Sessions { busy: true })]).await;
    let (link, mut statuses) = link(&host, no_daemon_exe());
    link.ships("another build".into());
    link.start();

    let status = wait_for(&mut statuses, is_connected).await;
    assert_eq!(update(status), Some(PendingUpdate { busy: 1 }));
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert!(!first.task.is_finished());

    link.update_now();

    first.exited().await;
}

#[tokio::test]
async fn the_shipped_build_is_kept() {
    let host = Host::new();
    let daemon = InProcess::serve(&host.dirs, vec![Arc::new(Sessions { busy: false })]).await;
    let (link, mut statuses) = link(&host, no_daemon_exe());
    let exe = std::env::current_exe().unwrap();
    link.ships(bitplane_sessiond::build::of(&exe).unwrap());
    link.start();

    let status = wait_for(&mut statuses, is_connected).await;

    assert_eq!(update(status), None);
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert!(!daemon.task.is_finished());
}

#[tokio::test]
async fn an_older_protocol_versions_daemon_is_stopped_before_connecting() {
    let host = Host::new();
    let older = Dirs {
        runtime: host.dirs.runtime.with_file_name("0"),
        state: host.dirs.state.with_file_name("0"),
    };
    std::fs::create_dir_all(&older.runtime).unwrap();
    std::fs::create_dir_all(&older.state).unwrap();
    let mut holder = std::process::Command::new("perl")
        .args([
            "-e",
            "use Fcntl qw(:flock); open(F, '>>', $ARGV[0]) or die; flock(F, LOCK_EX); print STDOUT \"locked\\n\"; STDOUT->flush; sleep 30",
        ])
        .arg(older.pidfile())
        .stdout(std::process::Stdio::piped())
        .spawn()
        .unwrap();
    let mut line = String::new();
    std::io::BufRead::read_line(
        &mut std::io::BufReader::new(holder.stdout.take().unwrap()),
        &mut line,
    )
    .unwrap();
    std::fs::write(older.pidfile(), holder.id().to_string()).unwrap();
    let _daemon = InProcess::serve(&host.dirs, vec![]).await;
    let (link, mut statuses) = link(&host, no_daemon_exe());
    let exe = std::env::current_exe().unwrap();
    link.ships(bitplane_sessiond::build::of(&exe).unwrap());
    link.start();

    wait_for(&mut statuses, is_connected).await;

    assert!(
        holder.try_wait().unwrap().is_some(),
        "the older daemon still runs"
    );
}

#[tokio::test]
async fn a_restart_ends_on_a_new_instance() {
    let host = Host::new();
    let first = InProcess::serve(&host.dirs, vec![]).await;
    let (link, mut statuses) = link(&host, no_daemon_exe());
    link.start();
    let before = instance(wait_for(&mut statuses, is_connected).await);

    let restart = tokio::spawn({
        let link = Arc::clone(&link);
        async move { link.restart().await }
    });
    assert_eq!(
        wait_for(&mut statuses, |_| true).await,
        DaemonStatus::Restarting
    );
    first.exited().await;
    restart.await.unwrap().unwrap();
    let _second = InProcess::serve(&host.dirs, vec![]).await;

    let status = wait_for(&mut statuses, |_| true).await;
    assert_ne!(instance(status), before);
}

#[tokio::test]
async fn a_restart_whose_daemon_never_starts_fails_with_its_log() {
    let host = Host::new();
    let first = InProcess::serve(&host.dirs, vec![]).await;
    let (link, mut statuses) = link(&host, no_daemon_exe());
    link.start();
    wait_for(&mut statuses, is_connected).await;

    link.restart().await.unwrap();
    first.exited().await;

    let status = wait_for(&mut statuses, |s| !matches!(s, DaemonStatus::Restarting)).await;
    let DaemonStatus::Failed {
        log,
        daemon_restart,
        ..
    } = status
    else {
        panic!("not failed: {status:?}")
    };
    assert!(daemon_restart);
    assert_eq!(log, Some(host.dirs.log().display().to_string()));
}

#[tokio::test]
async fn a_refused_restart_stays_connected() {
    let host = Host::new();
    let _daemon = Fake::serve(&host.dirs, Shutdown::Refuse);
    let (link, mut statuses) = link(&host, no_daemon_exe());
    link.start();
    let connected = wait_for(&mut statuses, is_connected).await;

    let error = link.restart().await.unwrap_err();

    assert_eq!(error, "busy saving");
    assert_eq!(link.status(), connected);
    assert!(link.handle().is_some());
}

#[tokio::test]
async fn a_restart_the_daemon_never_answers_stays_connected() {
    let host = Host::new();
    let _daemon = Fake::serve(&host.dirs, Shutdown::Ignore);
    let (link, mut statuses) = link(&host, no_daemon_exe());
    link.start();
    let connected = wait_for(&mut statuses, is_connected).await;

    let error = link.restart().await.unwrap_err();

    assert_eq!(error, "no reply");
    assert_eq!(link.status(), connected);
    assert!(link.handle().is_some());
}

#[tokio::test]
async fn a_restart_answered_by_the_same_instance_fails() {
    let host = Host::new();
    let _daemon = Fake::serve(&host.dirs, Shutdown::HangUp);
    let (link, mut statuses) = link(&host, no_daemon_exe());
    link.start();
    wait_for(&mut statuses, is_connected).await;

    link.restart().await.unwrap();

    let status = wait_for(&mut statuses, |s| !matches!(s, DaemonStatus::Restarting)).await;
    let DaemonStatus::Failed { daemon_restart, .. } = status else {
        panic!("not failed: {status:?}")
    };
    assert!(daemon_restart);
    link.retry();
    wait_for(&mut statuses, is_connected).await;
}

fn link(host: &Host, exe: &Path) -> (Arc<DaemonLink>, mpsc::UnboundedReceiver<DaemonStatus>) {
    let (tx, rx) = mpsc::unbounded_channel();
    let link = DaemonLink::new(
        Ok(host.dirs.clone()),
        exe.to_path_buf(),
        Arc::new(move |status| {
            let _ = tx.send(status);
        }),
    );
    (link, rx)
}

/// Starting it does nothing, so only an in-process daemon ever answers.
fn no_daemon_exe() -> &'static Path {
    Path::new("/usr/bin/true")
}

async fn wait_for(
    statuses: &mut mpsc::UnboundedReceiver<DaemonStatus>,
    matches: impl Fn(&DaemonStatus) -> bool,
) -> DaemonStatus {
    let deadline = Instant::now() + Duration::from_secs(15);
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

fn update(status: DaemonStatus) -> Option<PendingUpdate> {
    match status {
        DaemonStatus::Connected { update, .. } => update,
        other => panic!("not connected: {other:?}"),
    }
}

fn instance(status: DaemonStatus) -> String {
    match status {
        DaemonStatus::Connected { instance, .. } => instance,
        other => panic!("not connected: {other:?}"),
    }
}

/// A host's directories in a short temp dir (macOS caps socket paths at 104
/// bytes). A daemon the bundled binary leaves behind is sent SIGTERM through
/// its pidfile, only while it still holds the lock.
struct Host {
    dirs: Dirs,
    _root: tempfile::TempDir,
}

impl Host {
    fn new() -> Self {
        let root = tempfile::Builder::new()
            .prefix("cc")
            .tempdir_in("/tmp")
            .unwrap();
        let dirs = Dirs::for_version(&root.path().join("run"), &root.path().join("state"));
        Self { dirs, _root: root }
    }
}

impl Drop for Host {
    fn drop(&mut self) {
        if Pidfile::acquire(&self.dirs.pidfile()).is_ok() {
            return;
        }
        let Some(pid) = std::fs::read_to_string(self.dirs.pidfile())
            .ok()
            .and_then(|pid| pid.trim().parse::<i32>().ok())
            .filter(|pid| *pid > 0 && *pid != std::process::id() as i32)
        else {
            return;
        };
        // SAFETY: kill has no memory-safety preconditions.
        unsafe { libc::kill(pid, libc::SIGTERM) };
        let deadline = Instant::now() + Duration::from_secs(2);
        while self.dirs.socket().exists() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(10));
        }
    }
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
    /// Hangs up that connection without exiting.
    HangUp,
    /// Never answers, keeping the connection open.
    Ignore,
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
                ("daemon.shutdown", Shutdown::HangUp) => return,
                ("daemon.shutdown", Shutdown::Ignore) => continue,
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

/// `session.list` with one session, as busy as asked.
struct Sessions {
    busy: bool,
}

impl Module for Sessions {
    fn namespace(&self) -> &'static str {
        "session"
    }

    fn probe(&self, _env: &EnvMap) -> Availability {
        Availability::Available { info: None }
    }

    fn handle(&self, call: Call) -> BoxFuture<'_, Result<Value, RpcError>> {
        Box::pin(async move {
            match call.method.as_str() {
                "session.list" => Ok(serde_json::json!({ "sessions": [{
                    "id": "s1", "seq": 1, "root": "/", "size": { "cols": 80, "rows": 24 }, "attachments": 0,
                    "status": { "state": "running" },
                }] })),
                "session.busy" => Ok(serde_json::json!({ "busy": self.busy })),
                _ => Err(RpcError::new(RpcError::METHOD_NOT_FOUND, call.method)),
            }
        })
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
