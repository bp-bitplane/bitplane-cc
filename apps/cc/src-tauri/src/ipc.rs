//! Commands, events and specta registration (spec §7.2).
//!
//! `pty_write` and `session_attach` carry raw bytes and a `Channel`, which
//! specta can't describe, so they're registered beside the typed commands and
//! wrapped by hand in `src/ipc/pty.ts`.

use std::collections::BTreeMap;
use std::sync::Arc;

use bitplane_protocol::settings::{Settings, SettingsSetParams};

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::ipc::Invoke;
use tauri::ipc::{Channel, InvokeBody, InvokeResponseBody, Request};
use tauri::{State, Window, Wry};
use tauri_specta::{Builder, ErrorHandlingMode, Event, collect_commands, collect_events};

use crate::agents::AgentEvent;
use crate::app::{App, PlanesModel};
use crate::cc_settings::{CcSettings, CcSettingsStore, normalize_gateway_url};
use crate::contract::{BranchIntent, ErrorEnvelope};
use crate::daemon::{DaemonInfo, DaemonStatus, HostKey};
use crate::diff::{DiffMode, FileContents, FileDiff, FileText};
use crate::editor;
use crate::files::FileEntry;
use crate::gateway::EXPLICIT_GATEWAY_ENV;
use crate::git::Repo;
use crate::hub::{GatewayView, HostAgentKinds, HostDaemonStatus, Hub, HubSnapshot};
use crate::jobs::{CreateArgs, CreateEvent, CreateLogEvent};
use crate::planes::Project;
use crate::sessions::{
    AgentOpen, BusyInfo, OpenOptions, OutputSink, SessionError, SessionEvent, SessionId,
    SessionInfo,
};
use crate::settings::{self, SettingsError};
use crate::workspace::{FileTabsEvent, FilesEvent, GitTarget, SourceControlEvent};

pub type AppState = Arc<Hub>;
pub type CcSettingsState = Arc<CcSettingsStore>;

/// Header carrying the session id on `pty_write`.
pub const SESSION_HEADER: &str = "x-session-id";

/// Rust types that `src/ipc/bp-contract.ts`, bp's generated wire types, also
/// defines under the same name: `bindings.ts` imports them from there.
macro_rules! bp_contract {
    ($($name:ident),* $(,)?) => {
        $(impl Type for $name {
            fn definition(_: &mut specta::Types) -> specta::datatype::DataType {
                specta_typescript::define(concat!("import(\"./bp-contract\").", stringify!($name))).into()
            }
        })*

        #[cfg(test)]
        const BP_CONTRACT_TYPES: &[&str] = &[$(stringify!($name)),*];
    };
}

bp_contract!(ErrorEnvelope, BranchIntent);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct PlanesChanged(pub PlanesModel);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct SessionChanged(pub SessionEvent);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct AgentChanged(pub AgentEvent);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct AgentKindsChanged(pub HostAgentKinds);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct CreateChanged(pub CreateEvent);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct CreateLog(pub CreateLogEvent);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct SourceControlChanged(pub SourceControlEvent);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct FilesChanged(pub FilesEvent);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct FileTabsChanged(pub FileTabsEvent);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct DaemonChanged(pub HostDaemonStatus);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct GatewaysChanged(pub Vec<GatewayView>);

#[derive(Debug, Clone, Serialize, Deserialize, Type, Event)]
pub struct CcSettingsChanged(pub CcSettings);

/// The typed half of the IPC surface.
pub fn builder() -> Builder<Wry> {
    Builder::<Wry>::new()
        .commands(collect_commands![
            snapshot,
            refresh,
            session_open,
            session_restart,
            session_close,
            session_busy,
            session_rename,
            pty_resize,
            pty_ack,
            plane_create_draft,
            plane_create,
            plane_create_cancel,
            plane_create_dismiss,
            plane_open_in_vscode,
            plane_source_control,
            plane_git_watch,
            plane_list_dir,
            plane_files_watch,
            plane_open_file,
            plane_file_diff,
            plane_file_contents,
            plane_read_file,
            project_list,
            ui_state_load,
            ui_state_save,
            daemon_status,
            daemon_retry,
            daemon_info,
            daemon_restart,
            gateways,
            gateway_set,
            gateway_remove,
            gateway_retry,
            gateway_reveal_config,
            gateway_restart,
            host_set_icon,
            host_settings_get,
            host_settings_set,
            host_claude_lookup,
            cc_settings,
            cc_settings_set_accent,
        ])
        .events(collect_events![
            PlanesChanged,
            SessionChanged,
            AgentChanged,
            AgentKindsChanged,
            CreateChanged,
            CreateLog,
            SourceControlChanged,
            FilesChanged,
            FileTabsChanged,
            DaemonChanged,
            GatewaysChanged,
            CcSettingsChanged
        ])
        .error_handling(ErrorHandlingMode::Throw)
        .dangerously_cast_bigints_to_number()
}

/// Every command: the typed ones plus the raw transport.
pub fn invoke_handler(
    builder: &Builder<Wry>,
) -> impl Fn(Invoke<Wry>) -> bool + Send + Sync + 'static {
    let typed = builder.invoke_handler();
    let raw = raw_handler();
    move |invoke| match invoke.message.command() {
        "pty_write" | "session_attach" => raw(invoke),
        _ => typed(invoke),
    }
}

fn raw_handler() -> impl Fn(Invoke<Wry>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![pty_write, session_attach]
}

#[tauri::command]
#[specta::specta]
async fn snapshot(hub: State<'_, AppState>) -> Result<HubSnapshot, String> {
    Ok(hub.snapshot().await)
}

#[tauri::command]
#[specta::specta]
fn daemon_status(hub: State<'_, AppState>, host: HostKey) -> Result<DaemonStatus, String> {
    Ok(hub.host(&host)?.link.status())
}

#[tauri::command]
#[specta::specta]
fn daemon_info(hub: State<'_, AppState>, host: HostKey) -> Result<DaemonInfo, String> {
    Ok(hub.host(&host)?.link.info())
}

#[tauri::command]
#[specta::specta]
fn daemon_retry(hub: State<'_, AppState>, host: HostKey) -> Result<(), String> {
    hub.host(&host)?.link.retry();
    Ok(())
}

#[tauri::command]
#[specta::specta]
async fn daemon_restart(
    hub: State<'_, AppState>,
    host: HostKey,
    update: bool,
) -> Result<(), String> {
    hub.host(&host)?.link.restart(update).await
}

/// Every gateway with its hosts, cc's own first.
#[tauri::command]
#[specta::specta]
fn gateways(hub: State<'_, AppState>) -> Vec<GatewayView> {
    hub.gateways()
}

/// Adds the gateway at `url` or renames it, and connects to it; cc never
/// starts or stops a gateway it didn't start itself.
#[tauri::command]
#[specta::specta]
fn gateway_set(
    handle: tauri::AppHandle,
    hub: State<'_, AppState>,
    settings: State<'_, CcSettingsState>,
    url: String,
    name: Option<String>,
) -> Result<CcSettings, String> {
    fixed_gateways(&hub)?;
    let url = normalize_gateway_url(&url)?;
    let saved = settings.set_gateway(&url, name.as_deref())?;
    hub.sync_gateways(&saved.gateways);
    let _ = CcSettingsChanged(saved.clone()).emit(&handle);
    Ok(saved)
}

/// Forgets a gateway the user added; its hosts leave the plane list.
#[tauri::command]
#[specta::specta]
fn gateway_remove(
    handle: tauri::AppHandle,
    hub: State<'_, AppState>,
    settings: State<'_, CcSettingsState>,
    url: String,
) -> Result<CcSettings, String> {
    fixed_gateways(&hub)?;
    if hub
        .gateways()
        .iter()
        .any(|gateway| gateway.own && gateway.url == url)
    {
        return Err("cc's own gateway can't be removed".into());
    }
    let saved = settings.remove_gateway(&url)?;
    hub.sync_gateways(&saved.gateways);
    let _ = CcSettingsChanged(saved.clone()).emit(&handle);
    Ok(saved)
}

fn fixed_gateways(hub: &Hub) -> Result<(), String> {
    if hub.has_explicit_gateway() {
        return Err(format!(
            "cc was started with {EXPLICIT_GATEWAY_ENV}, so it uses only that gateway"
        ));
    }
    Ok(())
}

#[tauri::command]
#[specta::specta]
fn gateway_retry(hub: State<'_, AppState>, url: String) {
    hub.retry_gateway(&url);
}

/// Restarts a gateway cc started, so it applies its saved config.
#[tauri::command]
#[specta::specta]
async fn gateway_restart(hub: State<'_, AppState>, url: String) -> Result<(), String> {
    hub.restart_gateway(&url).await
}

/// Saves a host's icon to its gateway's config; `None` removes it. It applies when the gateway
/// restarts.
#[tauri::command]
#[specta::specta]
async fn host_set_icon(
    hub: State<'_, AppState>,
    host: HostKey,
    icon: Option<String>,
) -> Result<(), String> {
    hub.set_host_icon(&host, icon).await
}

/// Shows cc's own gateway's `config.toml` in the file manager.
#[tauri::command]
#[specta::specta]
fn gateway_reveal_config(hub: State<'_, AppState>) -> Result<(), String> {
    let path = hub
        .gateways()
        .into_iter()
        .find_map(|gateway| gateway.config_path.filter(|_| gateway.own))
        .ok_or("cc's own gateway has no config file")?;
    let path = std::path::PathBuf::from(path);
    let target = if path.exists() {
        path
    } else {
        path.parent()
            .map(std::path::Path::to_path_buf)
            .unwrap_or(path)
    };
    tauri_plugin_opener::reveal_item_in_dir(target).map_err(|e| e.to_string())
}

/// The host's sessiond settings: the file now, what is in effect, and what
/// the next start would resolve.
#[tauri::command]
#[specta::specta]
async fn host_settings_get(
    hub: State<'_, AppState>,
    host: HostKey,
) -> Result<Settings, SettingsError> {
    let host = hub.host(&host).map_err(SettingsError::other)?;
    settings::get(&host.link).await
}

#[tauri::command]
#[specta::specta]
async fn host_settings_set(
    hub: State<'_, AppState>,
    host: HostKey,
    params: SettingsSetParams,
) -> Result<Settings, SettingsError> {
    let host = hub.host(&host).map_err(SettingsError::other)?;
    settings::set(&host.link, params).await
}

/// Where `claude` would resolve with these, unsaved, env tables; `null`
/// unsets. Resolved over cc's own login env, which stands in for the local
/// daemon's capture.
#[tauri::command]
#[specta::specta]
fn host_claude_lookup(
    hub: State<'_, AppState>,
    env: BTreeMap<String, Option<String>>,
    agent_env: BTreeMap<String, Option<String>>,
) -> Option<String> {
    settings::claude_on_path(&hub.tool_env(), &env, &agent_env)
}

#[tauri::command]
#[specta::specta]
fn cc_settings(settings: State<'_, CcSettingsState>) -> CcSettings {
    settings.get()
}

/// Saves `accent` and tells every window.
#[tauri::command]
#[specta::specta]
fn cc_settings_set_accent(
    handle: tauri::AppHandle,
    settings: State<'_, CcSettingsState>,
    accent: String,
) -> Result<CcSettings, String> {
    let saved = settings.set_accent(&accent)?;
    let _ = CcSettingsChanged(saved.clone()).emit(&handle);
    Ok(saved)
}

#[tauri::command]
#[specta::specta]
async fn refresh(hub: State<'_, AppState>) -> Result<(), String> {
    hub.refresh().await
}

/// Open a session in a plane's root: an agent terminal running `agent`, or
/// without it a regular terminal. A missing root opens nothing and refreshes
/// the list, which marks the plane gone.
#[tauri::command]
#[specta::specta]
async fn session_open(
    hub: State<'_, AppState>,
    plane_id: String,
    agent: Option<AgentOpen>,
) -> Result<SessionInfo, OpenError> {
    let other = |message| OpenError::Other { message };
    let (app, id) = hub.plane(&plane_id).map_err(other)?;
    let dir = app.plane_dir(&id).map_err(other)?;
    let options = OpenOptions { name: None, agent };
    let result = app.sessions.open(&id, &dir, options).await;
    let info = refresh_if_gone(&app, result)
        .await
        .map_err(OpenError::from)?;
    Ok(SessionInfo { plane_id, ..info })
}

/// Why `session_open` failed; `agentLive` when the agent session to resume
/// already runs in another session.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(tag = "code", rename_all = "camelCase")]
pub enum OpenError {
    AgentLive { message: String },
    Other { message: String },
}

impl From<SessionError> for OpenError {
    fn from(error: SessionError) -> Self {
        let message = error.to_string();
        match error {
            SessionError::AgentLive => OpenError::AgentLive { message },
            _ => OpenError::Other { message },
        }
    }
}

#[tauri::command]
#[specta::specta]
async fn session_restart(hub: State<'_, AppState>, id: SessionId) -> Result<SessionInfo, String> {
    let app = hub.session(id)?;
    let result = app.sessions.restart(id).await;
    let info = refresh_if_gone(&app, result)
        .await
        .map_err(|e| e.to_string())?;
    Ok(SessionInfo {
        plane_id: crate::hub::plane_key(app.daemon().host(), &info.plane_id),
        ..info
    })
}

/// Closes the session for every client of the daemon.
#[tauri::command]
#[specta::specta]
async fn session_close(hub: State<'_, AppState>, id: SessionId) -> Result<(), String> {
    hub.session(id)?
        .sessions
        .close(id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
async fn session_busy(hub: State<'_, AppState>, id: SessionId) -> Result<BusyInfo, String> {
    hub.session(id)?
        .sessions
        .busy(id)
        .await
        .map_err(|e| e.to_string())
}

/// The tab's own name, apart from the title the program sets; `None` clears it.
#[tauri::command]
#[specta::specta]
async fn session_rename(
    hub: State<'_, AppState>,
    id: SessionId,
    name: Option<String>,
) -> Result<SessionInfo, String> {
    let app = hub.session(id)?;
    let info = app
        .sessions
        .rename(id, name)
        .await
        .map_err(|e| e.to_string())?;
    Ok(SessionInfo {
        plane_id: crate::hub::plane_key(app.daemon().host(), &info.plane_id),
        ..info
    })
}

#[tauri::command]
#[specta::specta]
fn pty_resize(hub: State<'_, AppState>, id: SessionId, cols: u16, rows: u16) -> Result<(), String> {
    hub.session(id)?
        .sessions
        .resize(id, cols, rows)
        .map_err(|e| e.to_string())
}

/// The cumulative count of bytes the terminal has drawn since it attached.
#[tauri::command]
#[specta::specta]
fn pty_ack(hub: State<'_, AppState>, id: SessionId, bytes: u64) {
    if let Ok(app) = hub.session(id) {
        app.sessions.ack(id, bytes);
    }
}

#[tauri::command]
#[specta::specta]
async fn plane_create_draft(
    hub: State<'_, AppState>,
    host: HostKey,
    id: String,
) -> Result<(), String> {
    hub.host(&host)?.app.planes.create_draft(&id).await
}

/// Starts `bp create` on `host` as a daemon job; returns the job.
#[tauri::command]
#[specta::specta]
async fn plane_create(
    hub: State<'_, AppState>,
    host: HostKey,
    args: CreateArgs,
) -> Result<String, String> {
    let job = hub.host(&host)?.app.jobs.create(args).await?;
    Ok(crate::hub::plane_key(&host, &job))
}

#[tauri::command]
#[specta::specta]
async fn plane_create_cancel(hub: State<'_, AppState>, job: String) -> Result<(), String> {
    let (app, job) = hub.plane(&job)?;
    app.jobs.cancel(&job).await
}

/// Forgets a finished create for every client of the daemon.
#[tauri::command]
#[specta::specta]
async fn plane_create_dismiss(hub: State<'_, AppState>, job: String) -> Result<(), String> {
    let (app, job) = hub.plane(&job)?;
    app.jobs.dismiss(&job).await
}

#[tauri::command]
#[specta::specta]
async fn plane_open_in_vscode(hub: State<'_, AppState>, plane_id: String) -> Result<(), String> {
    let (app, id) = hub.plane(&plane_id)?;
    if !app.daemon().is_on_this_machine() {
        return Err("only planes on this machine open in VS Code".into());
    }
    editor::open_in_vscode(&app.plane_dir(&id)?, &hub.tool_env()).await
}

#[tauri::command]
#[specta::specta]
async fn plane_source_control(
    hub: State<'_, AppState>,
    plane_id: String,
) -> Result<Vec<Repo>, String> {
    let (app, id) = hub.plane(&plane_id)?;
    let (root, members) = app.source_control_target(&id)?;
    app.workspace.source_control(&root, &members).await
}

/// Keep what `target` shows in this window current, through
/// `source_control_changed` and `file_tabs_changed`; `None` stops. Sync, so
/// calls apply in the order the frontend made them.
#[tauri::command]
#[specta::specta]
fn plane_git_watch(hub: State<'_, AppState>, window: Window, target: Option<GitTarget>) {
    hub.watch_git(window.label(), target);
}

/// One folder of a plane for Files; `path` is relative to the plane root.
#[tauri::command]
#[specta::specta]
async fn plane_list_dir(
    hub: State<'_, AppState>,
    plane_id: String,
    path: String,
) -> Result<Vec<FileEntry>, String> {
    let (app, id) = hub.plane(&plane_id)?;
    let (root, _) = app.source_control_target(&id)?;
    app.workspace.list_dir(&root, &path).await
}

/// Report changes in `dirs` of `plane_id` to this window through
/// `files_changed`; `None` stops. Sync, so calls apply in the order the
/// frontend made them.
#[tauri::command]
#[specta::specta]
fn plane_files_watch(
    hub: State<'_, AppState>,
    window: Window,
    plane_id: Option<String>,
    dirs: Vec<String>,
) {
    hub.watch_files(window.label(), plane_id.map(|id| (id, dirs)));
}

#[tauri::command]
#[specta::specta]
async fn plane_open_file(
    hub: State<'_, AppState>,
    plane_id: String,
    path: String,
    line: Option<u32>,
) -> Result<(), String> {
    let (app, id) = hub.plane(&plane_id)?;
    if !app.daemon().is_on_this_machine() {
        return Err("only files on this machine open in VS Code".into());
    }
    editor::open_file_in_vscode(&app.plane_dir(&id)?, &path, line, &hub.tool_env()).await
}

/// What a File tab of `path` in `mode` shows; `path` is relative to the plane
/// root. `force` diffs a file even past the size limit ("Show anyway").
#[tauri::command]
#[specta::specta]
async fn plane_file_diff(
    hub: State<'_, AppState>,
    plane_id: String,
    path: String,
    mode: DiffMode,
    force: bool,
) -> Result<FileDiff, String> {
    let (app, id) = hub.plane(&plane_id)?;
    let (root, members) = app.source_control_target(&id)?;
    app.workspace
        .file_diff(&root, &members, &path, mode, force)
        .await
}

/// Both sides of `path`'s diff in `mode`, for expanding unchanged context.
#[tauri::command]
#[specta::specta]
async fn plane_file_contents(
    hub: State<'_, AppState>,
    plane_id: String,
    path: String,
    mode: DiffMode,
) -> Result<FileContents, String> {
    let (app, id) = hub.plane(&plane_id)?;
    let (root, members) = app.source_control_target(&id)?;
    app.workspace
        .file_contents(&root, &members, &path, mode)
        .await
}

#[tauri::command]
#[specta::specta]
async fn plane_read_file(
    hub: State<'_, AppState>,
    plane_id: String,
    path: String,
) -> Result<FileText, String> {
    let (app, id) = hub.plane(&plane_id)?;
    let (root, _) = app.source_control_target(&id)?;
    app.workspace.read_file(&root, &path).await
}

#[tauri::command]
#[specta::specta]
async fn project_list(hub: State<'_, AppState>, host: HostKey) -> Result<Vec<Project>, String> {
    hub.host(&host)?.app.planes.projects().await
}

/// The frontend's own state (selection, collapsed planes, zoom), opaque here.
#[tauri::command]
#[specta::specta]
fn ui_state_load(hub: State<'_, AppState>) -> Option<String> {
    hub.ui_state_load()
}

#[tauri::command]
#[specta::specta]
fn ui_state_save(hub: State<'_, AppState>, json: String) -> Result<(), String> {
    hub.ui_state_save(&json)
}

/// Input: the raw body, with the session id in a header.
#[tauri::command]
fn pty_write(hub: State<'_, AppState>, request: Request<'_>) -> Result<(), String> {
    let id: SessionId = request
        .headers()
        .get(SESSION_HEADER)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok())
        .ok_or("missing session id header")?;
    let bytes = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        InvokeBody::Json(value) => value
            .as_str()
            .ok_or("the body must be raw bytes")?
            .as_bytes()
            .to_vec(),
    };
    hub.session(id)?
        .sessions
        .write(id, &bytes)
        .map_err(|e| e.to_string())
}

/// Bind an output channel at the terminal's size: it starts with a snapshot,
/// and acks count from zero again.
#[tauri::command]
fn session_attach(
    hub: State<'_, AppState>,
    id: SessionId,
    cols: u16,
    rows: u16,
    channel: Channel<InvokeResponseBody>,
) -> Result<(), String> {
    hub.session(id)?
        .sessions
        .attach(id, cols, rows, Arc::new(ChannelSink(channel)))
        .map_err(|e| e.to_string())
}

/// A missing root asks the daemon to re-read the list, which marks the
/// plane gone.
async fn refresh_if_gone(
    app: &App,
    result: Result<SessionInfo, SessionError>,
) -> Result<SessionInfo, SessionError> {
    if let Err(SessionError::RootMissing(_)) = &result {
        let _ = app.planes.refresh().await;
    }
    result
}

struct ChannelSink(Channel<InvokeResponseBody>);

impl OutputSink for ChannelSink {
    fn send(&self, bytes: Vec<u8>) -> bool {
        self.0.send(InvokeResponseBody::Raw(bytes)).is_ok()
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn every_bp_contract_type_is_exported_by_bp_contract_ts() {
        let contract = include_str!("../../../../src/ipc/bp-contract.ts");
        for name in super::BP_CONTRACT_TYPES {
            assert!(
                contract.contains(&format!("\nexport type {name} ")),
                "src/ipc/bp-contract.ts has no `{name}`"
            );
        }
    }
}
