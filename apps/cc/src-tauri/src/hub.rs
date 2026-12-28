//! Every gateway cc connects to and every host they list: cc's own
//! on-demand local gateway plus the remote ones the user added. Each listed
//! host gets its own daemon link and [`App`]; the hub routes commands to them
//! and tags what they emit, so the frontend sees one flat plane list.
//!
//! A plane or create job reaches the frontend under a key naming its gateway
//! URL, host id and own id ([`plane_key`]), so the same plane id on two hosts
//! is two planes. Tab ids are numbered across every host.

use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::atomic::AtomicU32;
use std::sync::{Arc, Mutex, Weak};
use std::time::Duration;

use bitplane_protocol::gateway::{GatewayMode, HostRun, HostStatus, HostTransport};
use serde::{Deserialize, Serialize};
use specta::Type;
use tokio::task::JoinHandle;

use crate::agents::{AgentEvent, AgentInfo, AgentKindInfo};
use crate::app::{App, DataDir, Emitters, PlanesModel, Snapshot};
use crate::cc_settings::GatewaySetting;
use crate::daemon::{DaemonLink, DaemonStatus, GatewayConfig, HostKey};
use crate::env::{self, EnvMap};
use crate::gateway::{self, LOCAL_GATEWAY_URL};
use crate::gateway_link::{GatewayLink, GatewayState};
use crate::jobs::{CreateEvent, CreateInfo, CreateLogEvent};
use crate::persist;
use crate::sessions::{SessionEvent, SessionId, SessionInfo};
use crate::workspace::{FileTabsEvent, FilesEvent, SourceControlEvent, WorkspaceEmitters};

/// How long `snapshot` waits for gateways to list their hosts.
const GATEWAYS_READY: Duration = Duration::from_secs(3);

const KEY_SEPARATOR: char = '\u{1f}';

/// The frontend's key for a plane or create job on `host`.
pub fn plane_key(host: &HostKey, id: &str) -> String {
    format!(
        "{}{KEY_SEPARATOR}{}{KEY_SEPARATOR}{id}",
        host.gateway, host.host
    )
}

/// The host and own id a [`plane_key`] names.
pub fn parse_plane_key(key: &str) -> Option<(HostKey, String)> {
    let mut parts = key.splitn(3, KEY_SEPARATOR);
    let (gateway, host, id) = (parts.next()?, parts.next()?, parts.next()?);
    Some((
        HostKey {
            gateway: gateway.into(),
            host: host.into(),
        },
        id.into(),
    ))
}

/// `gateways_changed`: every gateway, cc's own first, then as the user
/// added them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GatewayView {
    pub url: String,
    /// The user's name for it, else its URL's host.
    pub name: String,
    /// cc's own on-demand local gateway: always listed, never removed.
    pub own: bool,
    pub status: GatewayStatus,
    /// The last host list it sent; kept while it is unreachable.
    pub hosts: Vec<HostView>,
    /// Its `config.toml`, when it is cc's own and so on this machine.
    pub config_path: Option<String>,
    /// Its config file holds changes it doesn't use until it restarts; `None` while it is
    /// unreachable, or from a gateway too old to save them.
    pub pending_restart: Option<bool>,
    /// cc started it and can restart it.
    pub restartable: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum GatewayStatus {
    Connecting,
    Connected {
        version: String,
        /// The daemon version it runs on its gateway-run hosts.
        daemon_version: String,
        mode: GatewayMode,
    },
    Failed {
        message: String,
        log: Option<String>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HostView {
    pub key: HostKey,
    pub run: HostRun,
    pub transport: HostTransport,
    /// As the gateway reports it.
    pub status: HostStatus,
    /// Its planes are on this disk, so the editor hand-off is offered.
    pub on_this_machine: bool,
    /// The icon its `[hosts.<id>]` config names; the frontend defaults it.
    pub icon: Option<String>,
    /// The icon saved to the config for the gateway's next start, while it differs from `icon`;
    /// `""` when it was removed.
    pub saved_icon: Option<String>,
}

/// `daemon_changed`: one host's link.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct HostDaemonStatus {
    pub host: HostKey,
    pub status: DaemonStatus,
}

/// `agent_kinds_changed`: one host's agent kinds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct HostAgentKinds {
    pub host: HostKey,
    pub kinds: Vec<AgentKindInfo>,
}

/// One host's share of the snapshot.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HostSnapshot {
    pub host: HostKey,
    pub daemon: DaemonStatus,
    pub planes: PlanesModel,
    pub agent_kinds: Vec<AgentKindInfo>,
}

/// Everything the frontend mirrors, for `snapshot`.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HubSnapshot {
    pub gateways: Vec<GatewayView>,
    pub hosts: Vec<HostSnapshot>,
    pub sessions: Vec<SessionInfo>,
    pub agents: Vec<AgentInfo>,
    pub creates: Vec<CreateInfo>,
}

/// Where the hub's events go; the Tauri layer forwards them to the webview.
pub struct HubEmitters {
    pub gateways: Arc<dyn Fn(Vec<GatewayView>) + Send + Sync>,
    pub daemon: Arc<dyn Fn(HostDaemonStatus) + Send + Sync>,
    pub planes: Arc<dyn Fn(PlanesModel) + Send + Sync>,
    pub session: Arc<dyn Fn(SessionEvent) + Send + Sync>,
    pub agent: Arc<dyn Fn(AgentEvent) + Send + Sync>,
    pub agent_kinds: Arc<dyn Fn(HostAgentKinds) + Send + Sync>,
    pub create: Arc<dyn Fn(CreateEvent) + Send + Sync>,
    pub create_log: Arc<dyn Fn(CreateLogEvent) + Send + Sync>,
    pub workspace: WorkspaceEmitters,
}

/// How cc starts its own gateway.
#[derive(Debug, Clone, Default)]
pub struct OwnGateway {
    /// `http://127.0.0.1:<port>`.
    pub url: String,
    /// cc's bundled `bpg-server`.
    pub start: Option<PathBuf>,
    pub state_dir: PathBuf,
    pub start_env: Vec<(String, String)>,
    /// Given at launch: cc never starts, replaces or stops it, and it is the
    /// only gateway, saved ones included.
    pub explicit: bool,
}

pub struct Hub {
    me: Weak<Hub>,
    original_env: EnvMap,
    data_dir: Option<DataDir>,
    emit: HubEmitters,
    session_ids: Arc<AtomicU32>,
    own: OwnGateway,
    state: Mutex<State>,
}

/// A host's daemon link and the state mirrored from it.
pub struct HostStack {
    pub link: Arc<DaemonLink>,
    pub app: Arc<App>,
}

#[derive(Default)]
struct State {
    gateways: Vec<Gateway>,
    hosts: BTreeMap<HostKey, Arc<HostStack>>,
    /// Which host each tab is on.
    sessions: HashMap<SessionId, HostKey>,
    captured_env: Option<(EnvMap, Option<String>)>,
    started: bool,
}

struct Gateway {
    link: Arc<GatewayLink>,
    name: Option<String>,
    own: bool,
    /// Follows the link's state into the host stacks.
    follower: Option<JoinHandle<()>>,
}

impl Hub {
    /// Without a data dir nothing is saved.
    pub fn new(
        original_env: EnvMap,
        data_dir: Option<DataDir>,
        own: OwnGateway,
        emit: HubEmitters,
    ) -> Arc<Self> {
        Arc::new_cyclic(|me| Hub {
            me: me.clone(),
            original_env,
            data_dir,
            emit,
            session_ids: Arc::default(),
            own,
            state: Mutex::default(),
        })
    }

    /// cc's own local gateway at its default URL.
    pub fn own_gateway(start: Option<PathBuf>, state_dir: PathBuf) -> OwnGateway {
        OwnGateway {
            url: LOCAL_GATEWAY_URL.into(),
            start,
            state_dir,
            start_env: Vec::new(),
            explicit: false,
        }
    }

    pub fn explicit_gateway(url: String) -> OwnGateway {
        OwnGateway {
            url,
            explicit: true,
            ..OwnGateway::default()
        }
    }

    pub fn has_explicit_gateway(&self) -> bool {
        self.own.explicit
    }

    /// Connects to cc's own gateway and every gateway in `settings`, then
    /// captures the login shell's environment. Needs a tokio runtime.
    pub async fn start(&self, settings: &[GatewaySetting]) {
        self.state.lock().unwrap().started = true;
        self.sync_gateways(settings);
        let unfollowed: Vec<Arc<GatewayLink>> = {
            let state = self.state.lock().unwrap();
            state
                .gateways
                .iter()
                .filter(|gateway| gateway.follower.is_none())
                .map(|gateway| Arc::clone(&gateway.link))
                .collect()
        };
        for link in unfollowed {
            self.follow(link);
        }
        self.capture_env().await;
    }

    /// Makes the gateway list match `settings`: adds, removes and renames;
    /// cc's own gateway always stays.
    pub fn sync_gateways(&self, settings: &[GatewaySetting]) {
        let settings = if self.own.explicit { &[] } else { settings };
        let mut removed = Vec::new();
        let mut added = Vec::new();
        {
            let mut state = self.state.lock().unwrap();
            let own_name = settings
                .iter()
                .find(|setting| setting.url == self.own.url)
                .and_then(|setting| setting.name.clone());
            if !state.gateways.iter().any(|gateway| gateway.own) {
                let link = GatewayLink::new(GatewayConfig {
                    url: self.own.url.clone(),
                    start: self.own.start.clone(),
                    state_dir: self.own.state_dir.clone(),
                    start_env: self.own.start_env.clone(),
                });
                state.gateways.insert(
                    0,
                    Gateway {
                        link: Arc::clone(&link),
                        name: None,
                        own: true,
                        follower: None,
                    },
                );
                added.push(link);
            }
            let wanted: Vec<&GatewaySetting> = settings
                .iter()
                .filter(|setting| setting.url != self.own.url)
                .collect();
            let mut kept = Vec::new();
            for gateway in std::mem::take(&mut state.gateways) {
                let setting = wanted
                    .iter()
                    .find(|setting| setting.url == gateway.link.url());
                if gateway.own {
                    kept.push(Gateway {
                        name: own_name.clone(),
                        ..gateway
                    });
                } else if let Some(setting) = setting {
                    kept.push(Gateway {
                        name: setting.name.clone(),
                        ..gateway
                    });
                } else {
                    removed.push(gateway);
                }
            }
            for setting in wanted {
                if kept.iter().any(|gateway| gateway.link.url() == setting.url) {
                    continue;
                }
                let link = GatewayLink::new(GatewayConfig {
                    url: setting.url.clone(),
                    start: None,
                    state_dir: PathBuf::new(),
                    start_env: Vec::new(),
                });
                kept.push(Gateway {
                    link: Arc::clone(&link),
                    name: setting.name.clone(),
                    own: false,
                    follower: None,
                });
                added.push(link);
            }
            state.gateways = kept;
        }
        for gateway in removed {
            if let Some(follower) = gateway.follower {
                follower.abort();
            }
            gateway.link.stop();
            self.remove_hosts(gateway.link.url(), &[]);
        }
        if self.state.lock().unwrap().started {
            for link in added {
                self.follow(link);
            }
        }
        self.emit_gateways();
    }

    pub fn gateways(&self) -> Vec<GatewayView> {
        let state = self.state.lock().unwrap();
        state
            .gateways
            .iter()
            .map(|gateway| self.view(gateway, &state.hosts))
            .collect()
    }

    pub async fn set_host_icon(&self, host: &HostKey, icon: Option<String>) -> Result<(), String> {
        let link = self
            .gateway_link(&host.gateway)
            .ok_or_else(|| format!("no gateway {}", host.gateway))?;
        link.set_host_icon(&host.host, icon).await
    }

    pub async fn restart_gateway(&self, url: &str) -> Result<(), String> {
        let link = self
            .gateway_link(url)
            .ok_or_else(|| format!("no gateway {url}"))?;
        link.restart().await
    }

    /// Tries `url`'s gateway connection again at once.
    pub fn retry_gateway(&self, url: &str) {
        if let Some(link) = self.gateway_link(url) {
            link.retry();
        }
    }

    pub fn host(&self, key: &HostKey) -> Result<Arc<HostStack>, String> {
        self.state
            .lock()
            .unwrap()
            .hosts
            .get(key)
            .cloned()
            .ok_or_else(|| format!("{} isn't a host on {}", key.host, key.gateway))
    }

    pub fn hosts(&self) -> Vec<Arc<HostStack>> {
        self.state.lock().unwrap().hosts.values().cloned().collect()
    }

    /// The app holding the plane or create job `key`, and its own id there.
    pub fn plane(&self, key: &str) -> Result<(Arc<App>, String), String> {
        let (host, id) = parse_plane_key(key).ok_or_else(|| format!("no plane {key}"))?;
        Ok((self.host(&host)?.app.clone(), id))
    }

    /// The app holding tab `id`.
    pub fn session(&self, id: SessionId) -> Result<Arc<App>, String> {
        let host = self
            .state
            .lock()
            .unwrap()
            .sessions
            .get(&id)
            .cloned()
            .ok_or_else(|| format!("there's no session {id}"))?;
        Ok(self.host(&host)?.app.clone())
    }

    /// Re-reads every host's plane list and captures the environment again.
    pub async fn refresh(&self) -> Result<(), String> {
        let hosts = self.hosts();
        let refreshes = hosts.iter().map(|host| host.app.planes.refresh());
        let (results, ()) = tokio::join!(futures_util::future::join_all(refreshes), async {
            self.capture_env().await
        });
        results.into_iter().find(Result::is_err).unwrap_or(Ok(()))
    }

    pub async fn capture_env(&self) {
        let captured = env::capture(&self.original_env, env::CAPTURE_TIMEOUT).await;
        let hosts = {
            let mut state = self.state.lock().unwrap();
            state.captured_env = Some((captured.vars.clone(), captured.warning.clone()));
            state.hosts.values().cloned().collect::<Vec<_>>()
        };
        for host in hosts {
            host.app
                .set_env(captured.vars.clone(), captured.warning.clone());
        }
    }

    /// The environment the editor runs in.
    pub fn tool_env(&self) -> EnvMap {
        self.state
            .lock()
            .unwrap()
            .captured_env
            .as_ref()
            .map(|(vars, _)| vars.clone())
            .unwrap_or_else(|| self.original_env.clone())
    }

    pub fn ui_state_load(&self) -> Option<String> {
        std::fs::read_to_string(self.data_dir.as_ref()?.ui_state()).ok()
    }

    pub fn ui_state_save(&self, json: &str) -> Result<(), String> {
        let Some(dir) = &self.data_dir else {
            return Ok(());
        };
        persist::write_atomic(&dir.ui_state(), json.as_bytes()).map_err(|e| e.to_string())
    }

    /// Watch a plane's folders for `window`'s Files on its host, and nothing
    /// on any other; `None` stops.
    pub fn watch_files(&self, window: &str, target: Option<(String, Vec<String>)>) {
        let target = target.and_then(|(key, dirs)| Some((parse_plane_key(&key)?, dirs)));
        for (key, host) in self.host_entries() {
            let mine = target
                .as_ref()
                .filter(|((host, _), _)| *host == key)
                .map(|((_, id), dirs)| (id.clone(), dirs.clone()));
            host.app.watch_files(window, mine);
        }
    }

    /// Watch what `target` shows in `window` on its plane's host.
    pub fn watch_git(&self, window: &str, target: Option<crate::workspace::GitTarget>) {
        let target = target.and_then(|target| {
            let (host, id) = parse_plane_key(&target.plane_id)?;
            Some((
                host,
                crate::workspace::GitTarget {
                    plane_id: id,
                    ..target
                },
            ))
        });
        for (key, host) in self.host_entries() {
            let mine = target
                .as_ref()
                .filter(|(host, _)| *host == key)
                .map(|(_, target)| target.clone());
            host.app.watch_git(window, mine);
        }
    }

    pub fn close_window(&self, window: &str) {
        for host in self.hosts() {
            host.app.close_window(window);
        }
    }

    pub async fn snapshot(&self) -> HubSnapshot {
        let links: Vec<Arc<GatewayLink>> = {
            let state = self.state.lock().unwrap();
            state.gateways.iter().map(|g| Arc::clone(&g.link)).collect()
        };
        let ready = links.iter().map(|link| async move {
            let mut state = link.subscribe();
            let _ = tokio::time::timeout(
                GATEWAYS_READY,
                state.wait_for(|state| !matches!(state, GatewayState::Connecting)),
            )
            .await;
        });
        futures_util::future::join_all(ready).await;
        // Followers add the hosts a gateway listed just now.
        tokio::task::yield_now().await;
        let hosts = self.host_entries();
        let snapshots =
            futures_util::future::join_all(hosts.iter().map(|(_, host)| host.app.snapshot())).await;
        let mut snapshot = HubSnapshot {
            gateways: self.gateways(),
            hosts: Vec::new(),
            sessions: Vec::new(),
            agents: Vec::new(),
            creates: Vec::new(),
        };
        for ((key, host), app) in hosts.iter().zip(snapshots) {
            let Snapshot {
                planes,
                sessions,
                agents,
                agent_kinds,
                creates,
            } = app;
            {
                let mut state = self.state.lock().unwrap();
                for session in &sessions {
                    state.sessions.insert(session.id, key.clone());
                }
            }
            snapshot.hosts.push(HostSnapshot {
                host: key.clone(),
                daemon: host.link.status(),
                planes: rekey_planes(planes),
                agent_kinds,
            });
            snapshot
                .sessions
                .extend(sessions.into_iter().map(|s| rekey_session(key, s)));
            snapshot.agents.extend(agents);
            snapshot
                .creates
                .extend(creates.into_iter().map(|c| rekey_create(key, c)));
        }
        snapshot
    }

    fn host_entries(&self) -> Vec<(HostKey, Arc<HostStack>)> {
        let state = self.state.lock().unwrap();
        state
            .hosts
            .iter()
            .map(|(key, host)| (key.clone(), Arc::clone(host)))
            .collect()
    }

    fn gateway_link(&self, url: &str) -> Option<Arc<GatewayLink>> {
        let state = self.state.lock().unwrap();
        state
            .gateways
            .iter()
            .find(|gateway| gateway.link.url() == url)
            .map(|gateway| Arc::clone(&gateway.link))
    }

    /// Starts `link` and keeps its hosts' stacks in step with its host list.
    fn follow(&self, link: Arc<GatewayLink>) {
        let me = self.me.clone();
        let mut changes = link.subscribe();
        link.start();
        let url = link.url().to_string();
        let follower = tokio::spawn(async move {
            loop {
                let state = changes.borrow_and_update().clone();
                let Some(hub) = me.upgrade() else { return };
                hub.reconcile(&url, &state);
                drop(hub);
                if changes.changed().await.is_err() {
                    return;
                }
            }
        });
        let mut state = self.state.lock().unwrap();
        match state
            .gateways
            .iter_mut()
            .find(|gateway| Arc::ptr_eq(&gateway.link, &link))
        {
            Some(gateway) => gateway.follower = Some(follower),
            None => follower.abort(),
        }
    }

    /// Adds a stack for every host `state` lists and drops those it no longer
    /// does; a gateway that isn't connected keeps its hosts, shown stale.
    fn reconcile(&self, url: &str, state: &GatewayState) {
        if let GatewayState::Connected { hosts, .. } = state {
            let listed: Vec<String> = hosts.iter().map(|host| host.id.clone()).collect();
            if let Some(link) = self.gateway_link(url) {
                for id in &listed {
                    self.add_host(&link, id);
                }
            }
            self.remove_hosts(url, &listed);
        }
        self.emit_gateways();
    }

    fn add_host(&self, gateway: &Arc<GatewayLink>, id: &str) {
        let key = HostKey {
            gateway: gateway.url().to_string(),
            host: id.to_string(),
        };
        if self.state.lock().unwrap().hosts.contains_key(&key) {
            return;
        }
        let link = {
            let emit = Arc::clone(&self.emit.daemon);
            let host = key.clone();
            DaemonLink::on(
                gateway,
                id,
                Arc::new(move |status| {
                    emit(HostDaemonStatus {
                        host: host.clone(),
                        status,
                    })
                }),
            )
        };
        let app = App::new(
            self.original_env.clone(),
            &link,
            None,
            Arc::clone(&self.session_ids),
            self.emitters(&key),
        );
        let captured = {
            let mut state = self.state.lock().unwrap();
            state.hosts.insert(
                key,
                Arc::new(HostStack {
                    link: Arc::clone(&link),
                    app: Arc::clone(&app),
                }),
            );
            state.captured_env.clone()
        };
        if let Some((vars, warning)) = captured {
            app.set_env(vars, warning);
        }
        link.start();
    }

    /// Drops `url`'s hosts that aren't in `keep`.
    fn remove_hosts(&self, url: &str, keep: &[String]) {
        let removed: Vec<Arc<HostStack>> = {
            let mut state = self.state.lock().unwrap();
            let gone: Vec<HostKey> = state
                .hosts
                .keys()
                .filter(|key| key.gateway == url && !keep.contains(&key.host))
                .cloned()
                .collect();
            state.sessions.retain(|_, host| !gone.contains(host));
            gone.iter()
                .filter_map(|key| state.hosts.remove(key))
                .collect()
        };
        for host in removed {
            host.link.stop();
        }
    }

    fn emitters(&self, key: &HostKey) -> Emitters {
        let session = {
            let me = self.me.clone();
            let emit = Arc::clone(&self.emit.session);
            let host = key.clone();
            Arc::new(move |event: SessionEvent| {
                if let Some(hub) = me.upgrade() {
                    let mut state = hub.state.lock().unwrap();
                    match event.session {
                        Some(_) => state.sessions.insert(event.id, host.clone()),
                        None => state.sessions.remove(&event.id),
                    };
                }
                emit(SessionEvent {
                    id: event.id,
                    session: event.session.map(|s| rekey_session(&host, s)),
                });
            })
        };
        let planes = {
            let emit = Arc::clone(&self.emit.planes);
            Arc::new(move |model: PlanesModel| emit(rekey_planes(model)))
        };
        let agent_kinds = {
            let emit = Arc::clone(&self.emit.agent_kinds);
            let host = key.clone();
            Arc::new(move |kinds| {
                emit(HostAgentKinds {
                    host: host.clone(),
                    kinds,
                })
            })
        };
        let create = {
            let emit = Arc::clone(&self.emit.create);
            let host = key.clone();
            Arc::new(move |event: CreateEvent| {
                emit(CreateEvent {
                    job: plane_key(&host, &event.job),
                    id: plane_key(&host, &event.id),
                    create: event.create.map(|c| rekey_create(&host, c)),
                })
            })
        };
        let create_log = {
            let emit = Arc::clone(&self.emit.create_log);
            let host = key.clone();
            Arc::new(move |event: CreateLogEvent| {
                emit(CreateLogEvent {
                    job: plane_key(&host, &event.job),
                    id: plane_key(&host, &event.id),
                    text: event.text,
                })
            })
        };
        let workspace = {
            let WorkspaceEmitters {
                source_control,
                file_tabs,
                files,
            } = &self.emit.workspace;
            let (source_control, file_tabs, files) =
                (source_control.clone(), file_tabs.clone(), files.clone());
            let (a, b, c) = (key.clone(), key.clone(), key.clone());
            WorkspaceEmitters {
                source_control: Arc::new(move |window, event: SourceControlEvent| {
                    source_control(
                        window,
                        SourceControlEvent {
                            plane_id: plane_key(&a, &event.plane_id),
                            ..event
                        },
                    )
                }),
                file_tabs: Arc::new(move |window, event: FileTabsEvent| {
                    file_tabs(
                        window,
                        FileTabsEvent {
                            plane_id: plane_key(&b, &event.plane_id),
                        },
                    )
                }),
                files: Arc::new(move |window, event: FilesEvent| {
                    files(
                        window,
                        FilesEvent {
                            plane_id: plane_key(&c, &event.plane_id),
                            ..event
                        },
                    )
                }),
            }
        };
        Emitters {
            planes,
            session,
            agent: Arc::clone(&self.emit.agent),
            agent_kinds,
            create,
            create_log,
            workspace,
        }
    }

    fn emit_gateways(&self) {
        (self.emit.gateways)(self.gateways());
    }

    fn view(&self, gateway: &Gateway, hosts: &BTreeMap<HostKey, Arc<HostStack>>) -> GatewayView {
        let url = gateway.link.url().to_string();
        let state = gateway.link.state();
        let status = match &state {
            GatewayState::Connecting => GatewayStatus::Connecting,
            GatewayState::Connected { hello, .. } => GatewayStatus::Connected {
                version: hello.gateway.version.clone(),
                daemon_version: hello.daemon_version.clone(),
                mode: hello.gateway.mode,
            },
            GatewayState::Failed { message, log } => GatewayStatus::Failed {
                message: message.clone(),
                log: log.clone(),
            },
        };
        let listed: Vec<HostView> = match &state {
            GatewayState::Connected { hosts: listed, .. } => listed
                .iter()
                .map(|host| {
                    let key = HostKey {
                        gateway: url.clone(),
                        host: host.id.clone(),
                    };
                    HostView {
                        on_this_machine: host.transport == HostTransport::Local
                            && gateway::is_loopback(&url),
                        key,
                        run: host.run,
                        transport: host.transport,
                        status: host.status.clone(),
                        icon: host.icon.clone(),
                        saved_icon: host.saved_icon.clone(),
                    }
                })
                .collect(),
            // Unreachable: its hosts as last seen, from their links.
            _ => hosts
                .iter()
                .filter(|(key, _)| key.gateway == url)
                .map(|(key, host)| HostView {
                    key: key.clone(),
                    run: host.link.run().unwrap_or(HostRun::Unknown),
                    transport: host.link.transport().unwrap_or(HostTransport::Unknown),
                    status: HostStatus::Idle,
                    on_this_machine: host.link.is_on_this_machine(),
                    icon: host.link.icon(),
                    saved_icon: None,
                })
                .collect(),
        };
        GatewayView {
            name: gateway
                .name
                .clone()
                .unwrap_or_else(|| default_gateway_name(&url)),
            own: gateway.own && !self.own.explicit,
            config_path: (gateway.own && !self.own.explicit).then(|| {
                self.own
                    .state_dir
                    .parent()
                    .unwrap_or(&self.own.state_dir)
                    .join("config.toml")
                    .display()
                    .to_string()
            }),
            pending_restart: match &state {
                GatewayState::Connected {
                    pending_restart, ..
                } => *pending_restart,
                _ => None,
            },
            restartable: gateway.link.config().start.is_some()
                && matches!(&state, GatewayState::Connected { hello, .. } if hello.gateway.mode == GatewayMode::OnDemand),
            status,
            hosts: listed,
            url,
        }
    }
}

/// A gateway's URL's host, its name until the user gives one.
pub fn default_gateway_name(url: &str) -> String {
    let address = gateway::listen_address(url);
    match address.strip_prefix('[') {
        Some(rest) => rest.split(']').next().unwrap_or_default().to_string(),
        None => address
            .rsplit_once(':')
            .map_or(address.as_str(), |(host, _)| host)
            .to_string(),
    }
}

fn rekey_planes(model: PlanesModel) -> PlanesModel {
    let host = model.host.clone();
    PlanesModel {
        planes: model
            .planes
            .into_iter()
            .map(|row| crate::planes::PlaneRow {
                id: plane_key(&host, &row.id),
                ..row
            })
            .collect(),
        ..model
    }
}

fn rekey_session(host: &HostKey, session: SessionInfo) -> SessionInfo {
    SessionInfo {
        plane_id: plane_key(host, &session.plane_id),
        ..session
    }
}

fn rekey_create(host: &HostKey, create: CreateInfo) -> CreateInfo {
    CreateInfo {
        job: plane_key(host, &create.job),
        id: plane_key(host, &create.id),
        ..create
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_plane_key_names_its_gateway_host_and_id() {
        let host = HostKey {
            gateway: "http://box:7420".into(),
            host: "local".into(),
        };
        let key = plane_key(&host, "web-fix");
        assert_eq!(
            parse_plane_key(&key),
            Some((host.clone(), "web-fix".into()))
        );
        assert_ne!(
            key,
            plane_key(
                &HostKey {
                    gateway: "http://127.0.0.1:7420".into(),
                    host: "local".into()
                },
                "web-fix"
            )
        );
        assert_eq!(parse_plane_key("web-fix"), None);
    }

    #[test]
    fn a_gateway_is_named_after_its_urls_host() {
        assert_eq!(default_gateway_name("http://127.0.0.1:7420"), "127.0.0.1");
        assert_eq!(default_gateway_name("http://box.lan:7420"), "box.lan");
        assert_eq!(default_gateway_name("http://[::1]:7420"), "::1");
        assert_eq!(default_gateway_name("http://box"), "box");
    }
}
