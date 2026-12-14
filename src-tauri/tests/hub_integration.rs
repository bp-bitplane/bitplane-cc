//! The hub across two gateways: cc's own, whose `local` host bridges to a
//! daemon served in-process, and a remote one, whose user-run host `box` is
//! reached through a stub `ssh` that runs the remote command here.

mod support;

use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use bitplane_cc_lib::app::PlanesModel;
use bitplane_cc_lib::cc_settings::GatewaySetting;
use bitplane_cc_lib::daemon::{DaemonStatus, HostKey, USER_RUN_RESTART};
use bitplane_cc_lib::hub::{
    GatewayStatus, GatewayView, Hub, HubEmitters, OwnGateway, parse_plane_key,
};
use bitplane_cc_lib::sessions::OpenOptions;
use bitplane_cc_lib::workspace::WorkspaceEmitters;
use bitplane_protocol::gateway::{HostErrorPhase, HostRun, HostStatus, HostTransport};
use bitplane_sessiond::env::EnvMap;
use bitplane_sessiond::plane::Plane;
use bitplane_sessiond::server::{Config, serve};
use serde_json::json;
use tokio::sync::oneshot;

const WAIT: Duration = Duration::from_secs(15);

const FAKE_BP: &str = r#"#!/bin/sh
case " $* " in
*" --version "*) echo '{"version":"0.1.0","contract":1}'; exit 0 ;;
esac
cat >/dev/null
cat "$FAKE_BP/plane_list.stdout"
exit 3
"#;

#[tokio::test(flavor = "multi_thread")]
async fn planes_from_two_gateways_are_one_list_keyed_by_host() {
    let own = Server::new(&["alpha", "shared"]).await;
    let remote = Server::new(&["shared"]).await;
    let own_gateway = own.gateway(None);
    let remote_gateway = remote.gateway(Some(&remote.box_config()));
    let cc = Cc::start(&own_gateway, &[(&remote_gateway.url, Some("server"))]).await;

    let planes = cc
        .wait_for("both hosts' planes", |planes| {
            planes.len() == 2 && planes.iter().all(|model| !model.planes.is_empty())
        })
        .await;

    let mut rows: Vec<(HostKey, String)> = planes
        .iter()
        .flat_map(|model| model.planes.iter())
        .map(|row| {
            let (host, id) = parse_plane_key(&row.id).unwrap();
            assert_eq!(id, row.name);
            (host, id)
        })
        .collect();
    rows.sort();
    let local = HostKey {
        gateway: own_gateway.url.clone(),
        host: "local".into(),
    };
    let remote_box = HostKey {
        gateway: remote_gateway.url.clone(),
        host: "box".into(),
    };
    let mut expected = vec![
        (local.clone(), "alpha".to_string()),
        (local, "shared".into()),
        (remote_box, "shared".into()),
    ];
    expected.sort();
    assert_eq!(rows, expected);
}

#[tokio::test(flavor = "multi_thread")]
async fn gateways_list_their_hosts_with_who_runs_them() {
    let own = Server::new(&[]).await;
    let remote = Server::new(&[]).await;
    let own_gateway = own.gateway(None);
    let remote_gateway = remote.gateway(Some(&remote.box_config()));
    let cc = Cc::start(&own_gateway, &[(&remote_gateway.url, Some("server"))]).await;

    let gateways = cc
        .wait_for_gateways("box ready", |gateways| {
            host_status(gateways, "box") == Some(HostStatus::Ready)
        })
        .await;

    let [mine, theirs] = &gateways[..] else {
        panic!("{gateways:?}")
    };
    assert!(mine.own);
    assert_eq!(mine.url, own_gateway.url);
    assert_eq!(mine.name, "127.0.0.1");
    assert_eq!(mine.hosts[0].run, HostRun::Gateway);
    assert!(mine.hosts[0].on_this_machine);
    assert!(!theirs.own);
    assert_eq!(theirs.name, "server");
    assert!(theirs.config_path.is_none());
    assert!(matches!(theirs.status, GatewayStatus::Connected { .. }));
    let host = &theirs.hosts[0];
    assert_eq!(host.key.host, "box");
    assert_eq!(host.run, HostRun::User);
    assert_eq!(host.transport, HostTransport::System);
    assert!(!host.on_this_machine);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_user_run_host_without_a_daemon_shows_the_bridge_error() {
    let own = Server::new(&[]).await;
    let remote = Server::without_daemon();
    let own_gateway = own.gateway(None);
    let remote_gateway = remote.gateway(Some(&remote.box_config()));
    let cc = Cc::start(&own_gateway, &[(&remote_gateway.url, None)]).await;

    let gateways = cc
        .wait_for_gateways("box failing", |gateways| {
            matches!(host_status(gateways, "box"), Some(HostStatus::Error { .. }))
        })
        .await;

    let Some(HostStatus::Error { phase, message }) = host_status(&gateways, "box") else {
        unreachable!()
    };
    assert_eq!(phase, HostErrorPhase::Bridge);
    assert!(
        message.contains("no compatible daemon running"),
        "{message}"
    );
    let link = cc.hub.host(&box_key(&remote_gateway)).unwrap().link.clone();
    let DaemonStatus::Failed {
        message, gateway, ..
    } = link.status()
    else {
        panic!("{:?}", link.status())
    };
    assert!(!gateway);
    assert!(
        message.contains("no compatible daemon running"),
        "{message}"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn restarting_a_user_run_host_is_refused() {
    let own = Server::new(&[]).await;
    let remote = Server::new(&[]).await;
    let own_gateway = own.gateway(None);
    let remote_gateway = remote.gateway(Some(&remote.box_config()));
    let cc = Cc::start(&own_gateway, &[(&remote_gateway.url, None)]).await;
    cc.wait_for_gateways("box ready", |gateways| {
        host_status(gateways, "box") == Some(HostStatus::Ready)
    })
    .await;

    let link = cc.hub.host(&box_key(&remote_gateway)).unwrap().link.clone();

    assert_eq!(link.restart(false).await, Err(USER_RUN_RESTART.to_string()));
}

#[tokio::test(flavor = "multi_thread")]
async fn tabs_are_numbered_across_hosts_and_routed_to_theirs() {
    let own = Server::new(&["alpha"]).await;
    let remote = Server::new(&["alpha"]).await;
    let own_gateway = own.gateway(None);
    let remote_gateway = remote.gateway(Some(&remote.box_config()));
    let cc = Cc::start(&own_gateway, &[(&remote_gateway.url, None)]).await;
    cc.wait_for("both hosts' planes", |planes| {
        planes.len() == 2 && planes.iter().all(|model| !model.planes.is_empty())
    })
    .await;
    let local = HostKey {
        gateway: own_gateway.url.clone(),
        host: "local".into(),
    };

    let mine = open(&cc.hub, &local, &own.planes).await;
    let theirs = open(&cc.hub, &box_key(&remote_gateway), &remote.planes).await;

    assert_ne!(mine, theirs);
    let routed = cc.hub.session(theirs).unwrap();
    assert_eq!(routed.daemon().host(), &box_key(&remote_gateway));
}

#[tokio::test(flavor = "multi_thread")]
async fn removing_a_gateway_drops_its_hosts() {
    let own = Server::new(&[]).await;
    let remote = Server::new(&[]).await;
    let own_gateway = own.gateway(None);
    let remote_gateway = remote.gateway(Some(&remote.box_config()));
    let cc = Cc::start(&own_gateway, &[(&remote_gateway.url, None)]).await;
    cc.wait_for_gateways("box ready", |gateways| {
        host_status(gateways, "box") == Some(HostStatus::Ready)
    })
    .await;

    cc.hub.sync_gateways(&[]);

    assert!(cc.hub.host(&box_key(&remote_gateway)).is_err());
    let gateways = cc.hub.gateways();
    assert_eq!(gateways.len(), 1);
    assert!(gateways[0].own);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_host_removed_from_config_leaves_once_its_gateway_restarts() {
    let own = Server::new(&[]).await;
    let remote = Server::new(&[]).await;
    let own_gateway = own.gateway(None);
    let mut remote_gateway = remote.gateway(Some(&remote.box_config()));
    let cc = Cc::start(&own_gateway, &[(&remote_gateway.url, None)]).await;
    cc.wait_for_gateways("box ready", |gateways| {
        host_status(gateways, "box") == Some(HostStatus::Ready)
    })
    .await;
    let address = remote_gateway.url.trim_start_matches("http://").to_string();

    remote_gateway.stop();
    let _restarted = support::TestGateway::start_with(
        &remote.root,
        Some("[hosts.other]\ndestination = \"other\"\ncommand = \"true\"\n"),
        &address,
    );

    cc.wait_for_gateways("box gone", |gateways| {
        host_status(gateways, "other").is_some() && host_status(gateways, "box").is_none()
    })
    .await;
    assert!(cc.hub.host(&box_key(&remote_gateway)).is_err());
}

#[tokio::test(flavor = "multi_thread")]
async fn an_explicit_gateway_is_the_only_one_and_cant_be_changed() {
    let theirs = Server::new(&[]).await;
    let other = Server::new(&[]).await;
    let explicit = theirs.gateway(Some(&theirs.box_config()));
    let saved = other.gateway(None);
    let cc = Cc::start_with(
        Hub::explicit_gateway(explicit.url.clone()),
        &[(&saved.url, Some("saved"))],
    )
    .await;

    let gateways = cc
        .wait_for_gateways("box ready", |gateways| {
            host_status(gateways, "box") == Some(HostStatus::Ready)
        })
        .await;
    cc.hub.sync_gateways(&[GatewaySetting {
        url: saved.url.clone(),
        name: None,
    }]);

    let [only] = &gateways[..] else {
        panic!("{gateways:?}")
    };
    assert_eq!(only.url, explicit.url);
    assert!(!only.own);
    assert!(only.config_path.is_none());
    assert!(cc.hub.has_explicit_gateway());
    assert_eq!(cc.hub.gateways().len(), 1);
}

/// A daemon with the plane module served in-process under `root`, as the
/// `local` instance every gateway under `root` bridges to.
struct Server {
    root: PathBuf,
    planes: PathBuf,
    _dir: tempfile::TempDir,
    _daemon: Option<oneshot::Sender<()>>,
}

impl Server {
    async fn new(listed: &[&str]) -> Self {
        let mut server = Self::without_daemon();
        let (control, bin) = (server.root.join("control"), server.root.join("bin"));
        for dir in [&control, &bin, &server.planes] {
            std::fs::create_dir_all(dir).unwrap();
        }
        let bp = bin.join("bp");
        std::fs::write(&bp, FAKE_BP).unwrap();
        std::fs::set_permissions(&bp, std::fs::Permissions::from_mode(0o755)).unwrap();
        server.list(&control, listed);
        let dirs = support::daemon_dirs(&server.root);
        let env = EnvMap::from([
            ("PATH".into(), format!("{}:/usr/bin:/bin", bin.display())),
            (
                "HOME".into(),
                server.root.join("home").display().to_string(),
            ),
            ("SHELL".into(), "/bin/sh".into()),
            ("FAKE_BP".into(), control.display().to_string()),
            (
                "BITPLANE_PLANES_DIR".into(),
                server.planes.display().to_string(),
            ),
        ]);
        let (stop, stopped) = oneshot::channel::<()>();
        let config = Config {
            dirs: dirs.clone(),
            listener: None,
            // SAFETY: getuid has no preconditions.
            peer_uid: unsafe { libc::getuid() },
            modules: vec![
                Plane::module(),
                bitplane_sessiond::session::Sessions::module(),
            ],
            env: Some(env),
            settings: dirs.state.join("settings.toml"),
            home: dirs.state.join("home"),
            on_ready: None,
        };
        tokio::spawn(serve(config, async move {
            let _ = stopped.await;
        }));
        while !dirs.socket().exists() {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        server._daemon = Some(stop);
        server
    }

    fn without_daemon() -> Self {
        // Short paths: macOS caps a socket path at 104 bytes.
        let dir = tempfile::Builder::new()
            .prefix("cc")
            .tempdir_in("/tmp")
            .unwrap();
        let root = dir.path().canonicalize().unwrap();
        Self {
            planes: root.join("planes"),
            root,
            _dir: dir,
            _daemon: None,
        }
    }

    fn gateway(&self, config: Option<&str>) -> support::TestGateway {
        support::TestGateway::start_with(&self.root, config, "127.0.0.1:0")
    }

    /// One user-run host, `box`, whose `ssh` bridges to this server's daemon.
    fn box_config(&self) -> String {
        format!(
            "[hosts.box]\ndestination = \"me@box\"\ncommand = \"{} stdio --no-start\"\n",
            support::DAEMON
        )
    }

    fn list(&self, control: &Path, ids: &[&str]) {
        let planes: Vec<_> = ids
            .iter()
            .map(|id| {
                let dir = self.planes.join(id);
                std::fs::create_dir_all(&dir).unwrap();
                std::fs::write(dir.join("plane.toml"), "version = 1\n").unwrap();
                json!({
                    "id": id,
                    "directory": dir,
                    "created_at": null,
                    "members": [],
                    "health": {"checked": "cheap", "findings": []},
                })
            })
            .collect();
        let response = json!({"action": "plane_list", "planes": planes});
        std::fs::write(control.join("plane_list.stdout"), response.to_string()).unwrap();
    }
}

/// A hub with `own` as cc's own gateway (never started) and `added` as the
/// user's.
struct Cc {
    hub: Arc<Hub>,
    planes: Arc<Mutex<Vec<PlanesModel>>>,
    gateways: Arc<Mutex<Vec<GatewayView>>>,
}

impl Cc {
    async fn start(own: &support::TestGateway, added: &[(&str, Option<&str>)]) -> Self {
        let own = OwnGateway {
            url: own.url.clone(),
            start: None,
            state_dir: own.state_dir.clone(),
            start_env: Vec::new(),
            explicit: false,
        };
        Self::start_with(own, added).await
    }

    async fn start_with(own: OwnGateway, added: &[(&str, Option<&str>)]) -> Self {
        let planes: Arc<Mutex<Vec<PlanesModel>>> = Arc::default();
        let gateways: Arc<Mutex<Vec<GatewayView>>> = Arc::default();
        let emit_planes = Arc::clone(&planes);
        let emit_gateways = Arc::clone(&gateways);
        let hub = Hub::new(
            EnvMap::new(),
            None,
            own,
            HubEmitters {
                gateways: Arc::new(move |list| *emit_gateways.lock().unwrap() = list),
                daemon: Arc::new(|_| {}),
                planes: Arc::new(move |model: PlanesModel| {
                    let mut planes = emit_planes.lock().unwrap();
                    planes.retain(|known| known.host != model.host);
                    planes.push(model);
                }),
                session: Arc::new(|_| {}),
                agent: Arc::new(|_| {}),
                agent_kinds: Arc::new(|_| {}),
                create: Arc::new(|_| {}),
                create_log: Arc::new(|_| {}),
                workspace: WorkspaceEmitters {
                    files: Arc::new(|_, _| {}),
                    source_control: Arc::new(|_, _| {}),
                    file_tabs: Arc::new(|_, _| {}),
                },
            },
        );
        let settings: Vec<GatewaySetting> = added
            .iter()
            .map(|(url, name)| GatewaySetting {
                url: url.to_string(),
                name: name.map(String::from),
            })
            .collect();
        tokio::spawn({
            let hub = Arc::clone(&hub);
            async move { hub.start(&settings).await }
        });
        Self {
            hub,
            planes,
            gateways,
        }
    }

    async fn wait_for(
        &self,
        what: &str,
        done: impl Fn(&[PlanesModel]) -> bool,
    ) -> Vec<PlanesModel> {
        let deadline = Instant::now() + WAIT;
        loop {
            let planes = self.planes.lock().unwrap().clone();
            if done(&planes) {
                return planes;
            }
            assert!(
                Instant::now() < deadline,
                "timed out waiting for {what}: {planes:?}"
            );
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    }

    async fn wait_for_gateways(
        &self,
        what: &str,
        done: impl Fn(&[GatewayView]) -> bool,
    ) -> Vec<GatewayView> {
        let deadline = Instant::now() + WAIT;
        loop {
            let gateways = self.gateways.lock().unwrap().clone();
            if done(&gateways) {
                return gateways;
            }
            assert!(
                Instant::now() < deadline,
                "timed out waiting for {what}: {gateways:?}"
            );
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    }
}

fn host_status(gateways: &[GatewayView], id: &str) -> Option<HostStatus> {
    gateways
        .iter()
        .flat_map(|gateway| gateway.hosts.iter())
        .find(|host| host.key.host == id)
        .map(|host| host.status.clone())
}

fn box_key(gateway: &support::TestGateway) -> HostKey {
    HostKey {
        gateway: gateway.url.clone(),
        host: "box".into(),
    }
}

async fn open(hub: &Hub, host: &HostKey, planes: &Path) -> u32 {
    let app = hub.host(host).unwrap().app.clone();
    let deadline = Instant::now() + WAIT;
    loop {
        match app
            .sessions
            .open("alpha", &planes.join("alpha"), OpenOptions::default())
            .await
        {
            Ok(tab) => return tab.id,
            Err(error) => {
                assert!(Instant::now() < deadline, "{error}");
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
        }
    }
}
