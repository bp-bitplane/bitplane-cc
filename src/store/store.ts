/**
 * The frontend store (spec §7.1): a mirror of the backend's state, kept
 * current by full-state events, plus UI state that lives only here.
 */

import { applyAccent } from "@bitplane/ui/accent";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { create } from "zustand";
import { DEFAULT_BRANCH_INTENT } from "../create-plane/branchIntent";
import {
  type AgentEvent,
  type AgentInfo,
  type AgentKindInfo,
  type AgentOpen,
  type AppStatus,
  type CcSettings,
  type CreateArgs,
  type CreateEvent,
  type CreateInfo,
  type CreateLogEvent,
  commands,
  type DaemonInfo,
  type DaemonStatus,
  type ErrorEnvelope,
  events,
  type FilesEvent,
  type FileTabsEvent,
  type GatewayView,
  type GitTarget,
  type HostAgentKinds,
  type HostDaemonStatus,
  type HostKey,
  type HubSnapshot,
  type OpenError,
  type PlaneRow,
  type PlanesModel,
  ptyWrite,
  type Repo,
  type SessionEvent,
  type SessionInfo,
  type Settings,
  type SourceControlEvent,
} from "../ipc";
import { detectPlatform, type Platform } from "../keymap";
import type { Edits } from "../settings/draft";
import { type FileTab, type FileTabKey, type FileTabMode, fileTabKey } from "../tabs/fileTabs";
import { toolPanelView } from "../tool-bar/toolPanelView";
import type { Tool } from "../tool-bar/tools";
import {
  allHosts,
  hostId,
  hostOfPlane,
  isStale,
  ownLocalHost,
  planeHostId,
  planeKey,
  planeName,
} from "./hosts";
import {
  activeSession,
  activeTabId,
  fileTabsOf,
  findPlane,
  hostIdOfPlane,
  sessionOfAgent,
  sessionsOf,
  shownPlaneId,
  tabsOf,
} from "./selectors";
import { fromSaved, SAVE_DELAY_MS, toSaved } from "./uiState";

export const DEFAULT_FONT_SIZE = 12;
const MIN_FONT_SIZE = 8;
const MAX_FONT_SIZE = 32;
export const DEFAULT_TOOL_PANEL_WIDTH = 320;
export const MIN_TOOL_PANEL_WIDTH = 220;
export const MAX_TOOL_PANEL_WIDTH = 640;
export const DEFAULT_SIDEBAR_WIDTH = 270;
export const MIN_SIDEBAR_WIDTH = 200;
export const MAX_SIDEBAR_WIDTH = 480;

export type Dialog =
  | { kind: "palette" }
  | { kind: "launcher"; planeId: string }
  | {
      kind: "create";
      initial: CreateArgs | null;
      failure: CreateFailure | null;
      duplicateOf: string | null;
      /** The host it creates on; the picker starts here. */
      host: HostKey | null;
    }
  | { kind: "createLog"; planeId: string }
  | { kind: "confirmClose"; sessionId: number; processName: string }
  | { kind: "daemonInfo"; host: string; info: DaemonInfo | null }
  | { kind: "confirmRestart"; host: string; sessions: RestartSession[]; update: boolean }
  | { kind: "confirmGatewayRestart"; url: string; sessions: RestartSession[] };

/** A sidebar row: the plane with its host, greyed while the host isn't ready. */
export interface ShownPlane extends PlaneRow {
  host: HostKey;
  stale: boolean;
}

/** Every host's planes as one list, sorted by plane id. */
export interface MergedPlanes {
  status: AppStatus;
  planesDir: string | null;
  planesDirExists: boolean;
  refreshedAt: number | null;
  envWarning: string | null;
  planes: ShownPlane[];
}

/** A running session a daemon restart ends, as the confirmation lists it. */
export interface RestartSession {
  id: number;
  /** What runs in it when it's busy. */
  busy: string | null;
}

/** One host's page in Settings. */
export interface HostPage {
  /** `null` until the first `settings.get` answers. */
  settings: Settings | null;
  loadError: string | null;
  edits: Edits;
  /** The file changed on disk under the draft; the draft was rebased. */
  conflict: boolean;
  saveError: string | null;
  saving: boolean;
  info: DaemonInfo | null;
}

/** A Session tab by session id, or a File tab by its key within the plane. */
export type TabId = number | FileTabKey;

export type DiffStyle = "unified" | "split";

/** The sidebar's tab: planes grouped by host, or every session by its last reply. */
export type SidebarView = "planes" | "recent";

export interface CreateFailure {
  envelope: ErrorEnvelope | null;
  /** bp's log, shown for `create_aborted`. */
  log: string | null;
  retryable: boolean;
}

export interface State {
  platform: Platform;
  /** Derived from `hostPlanes`, `gateways` and `daemons`. */
  planes: MergedPlanes;
  /** Host id → its last plane list, kept while the host isn't ready. */
  hostPlanes: Record<string, PlanesModel>;
  /** Every gateway, cc's own first, with the hosts it lists. */
  gateways: GatewayView[];
  /** The host the sidebar shows, as a host id; `null` for all. */
  hostFilter: string | null;
  sessions: Record<number, SessionInfo>;
  /** Agents by their agent session id; a tab finds its own by its `key`. */
  agents: Record<string, AgentInfo>;
  /** Host id → the agent kinds its daemon can launch, or why not. */
  agentKinds: Record<string, AgentKindInfo[]>;
  /** Plane id → its create, the latest when there are several. */
  creates: Record<string, CreateInfo>;
  /** New plane id → the plane it duplicates, while its create runs. */
  duplicates: Record<string, string>;

  selectedPlaneId: string | null;
  activeTab: Record<string, TabId>;
  /** Plane id → its File tabs, in tab order; never saved. */
  fileTabs: Record<string, FileTab[]>;
  /** Planes the user collapsed; a plane with sessions starts expanded. */
  collapsed: Record<string, boolean>;
  /** Host id → its section collapsed in the sidebar; saved. */
  hostCollapsed: Record<string, boolean>;
  sidebarView: SidebarView;
  dialog: Dialog | null;
  fontSize: number;
  /** Planes showing the dismissible "Post-create script failed" banner. */
  scriptFailed: Record<string, true>;
  notice: string | null;
  /** Host id → cc's connection to that host's session daemon. */
  daemons: Record<string, DaemonStatus>;
  toolPanelOpen: boolean;
  /** The tool the panel shows when open; kept while it's collapsed. */
  activeTool: Tool;
  toolPanelWidth: number;
  sidebarWidth: number;
  /** How File tabs lay out a diff; saved. */
  diffStyle: DiffStyle;
  sourceControl: SourceControl | null;
  /** Repo path → collapsed in Source control; never saved. */
  repoCollapsed: Record<string, boolean>;
  /** Plane id → folders expanded in Files, as tree paths; never saved. */
  filesExpanded: Record<string, string[]>;
  /** The Settings dialog's page, `"cc"` or a host id (see `hostId`); `null` while closed. */
  settingsPage: string | null;
  /** cc's own settings file, as cc started with it plus the UI's changes. */
  cc: CcSettings | null;
  ccError: string | null;
  hosts: Record<string, HostPage>;
  /** The last daemon restart this window asked for was refused by `instance`, which a new instance clears. */
  restartError: { host: string; message: string; instance: string } | null;
}

/** The last Source control read, for one plane. */
export interface SourceControl {
  planeId: string;
  /** `null` until the first read for this plane succeeds. */
  repos: Repo[] | null;
  error: string | null;
  loading: boolean;
}

export const initialState = (): State => ({
  platform: detectPlatform(),
  planes: emptyPlanes(),
  hostPlanes: {},
  gateways: [],
  hostFilter: null,
  sessions: {},
  agents: {},
  agentKinds: {},
  creates: {},
  duplicates: {},
  selectedPlaneId: null,
  activeTab: {},
  fileTabs: {},
  collapsed: {},
  hostCollapsed: {},
  sidebarView: "planes",
  dialog: null,
  fontSize: DEFAULT_FONT_SIZE,
  scriptFailed: {},
  notice: null,
  daemons: {},
  toolPanelOpen: false,
  activeTool: "sourceControl",
  toolPanelWidth: DEFAULT_TOOL_PANEL_WIDTH,
  sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
  diffStyle: "unified",
  sourceControl: null,
  repoCollapsed: {},
  filesExpanded: {},
  settingsPage: null,
  cc: null,
  ccError: null,
  hosts: {},
  restartError: null,
});

export const useStore = create<State>()(initialState);

const get = useStore.getState;

/** Sessions already reported closed, so a late `session_open` reply can't revive one. */
const closedSessions = new Set<number>();
const set = useStore.setState;

/** Bumped per Source control read, so a slow reply for another plane is dropped. */
let sourceControlRead = 0;

/** Folders of a plane Files should list again; `"all"` after a refresh. */
export interface FilesSignal {
  planeId: string;
  dirs: string[] | "all";
}

const filesListeners = new Set<(signal: FilesSignal) => void>();

const fileTabListeners = new Set<(planeId: string) => void>();

/** Plane id → how many mounted views show its Source control. */
const sourceControlMounts = new Map<string, number>();

/** The last target sent to the git watcher, as JSON. */
let gitWatchSent = "null";

/** Load the snapshot and follow backend events. Returns an unsubscribe. */
export async function connect(): Promise<() => void> {
  // These are sent with emit_to; a plain listen would also hear other windows'.
  const here = getCurrentWebviewWindow();
  const unlisten = await Promise.all([
    events.planesChanged.listen((e) => applyPlanes(e.payload)),
    events.sessionChanged.listen((e) => applySession(e.payload)),
    events.agentChanged.listen((e) => applyAgent(e.payload)),
    events.agentKindsChanged.listen((e) => applyAgentKinds(e.payload)),
    events.createChanged.listen((e) => applyCreate(e.payload)),
    events.sourceControlChanged(here).listen((e) => applySourceControl(e.payload)),
    events.filesChanged(here).listen((e) => applyFilesChanged(e.payload)),
    events.fileTabsChanged(here).listen((e) => applyFileTabsChanged(e.payload)),
    events.createLog.listen((e) => applyCreateLog(e.payload)),
    events.daemonChanged.listen((e) => applyDaemon(e.payload)),
    events.gatewaysChanged.listen((e) => applyGateways(e.payload)),
    events.ccSettingsChanged.listen((e) => applyCcSettings(e.payload)),
  ]);
  const cc = await commands.ccSettings().catch(() => null);
  if (cc) applyCcSettings(cc);
  loadSnapshot(await commands.snapshot());
  loadUiState(await commands.uiStateLoad().catch(() => null));
  const stopSaving = saveUiStateOnChange();
  const stopGitWatch = followGitWatch();
  return () => {
    stopSaving();
    stopGitWatch();
    for (const stop of unlisten) stop();
  };
}

export function loadUiState(json: string | null): void {
  const saved = fromSaved(json, get().sessions, ownLocalHost(get().gateways));
  if (saved.fontSize !== undefined) saved.fontSize = clampFontSize(saved.fontSize);
  if (saved.toolPanelWidth !== undefined) {
    saved.toolPanelWidth = clampToolPanelWidth(saved.toolPanelWidth);
  }
  if (saved.sidebarWidth !== undefined) saved.sidebarWidth = clampSidebarWidth(saved.sidebarWidth);
  set((state) => ({ ...saved, activeTab: { ...state.activeTab, ...saved.activeTab } }));
}

/** Save the UI state shortly after it changes. Returns an unsubscribe. */
export function saveUiStateOnChange(): () => void {
  let saved = JSON.stringify(toSaved(get()));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = useStore.subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const json = JSON.stringify(toSaved(get()));
      if (json === saved) return;
      saved = json;
      void commands.uiStateSave(json).catch(() => undefined);
    }, SAVE_DELAY_MS);
  });
  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}

export function loadSnapshot(snapshot: HubSnapshot): void {
  const sessions = Object.fromEntries(snapshot.sessions.map((s) => [s.id, s]));
  const agents = Object.fromEntries(snapshot.agents.map((a) => [a.agentSession, a]));
  const creates: Record<string, CreateInfo> = {};
  for (const create of snapshot.creates) {
    const shown = creates[create.id];
    if (!shown || create.startedAt >= shown.startedAt) creates[create.id] = create;
  }
  const scriptFailed: Record<string, true> = {};
  for (const create of Object.values(creates)) {
    if (create.status.kind === "scriptFailed") scriptFailed[create.id] = true;
  }
  const byHost = <T>(value: (host: HubSnapshot["hosts"][number]) => T) =>
    Object.fromEntries(snapshot.hosts.map((host) => [hostId(host.host), value(host)]));
  setMirror({
    gateways: snapshot.gateways,
    hostPlanes: byHost((host) => host.planes),
    daemons: byHost((host) => host.daemon),
  });
  set({ sessions, agents, creates, scriptFailed, agentKinds: byHost((host) => host.agentKinds) });
}

export function applyPlanes(model: PlanesModel): void {
  setMirror({ hostPlanes: { ...get().hostPlanes, [hostId(model.host)]: model } });
}

export function applyGateways(gateways: GatewayView[]): void {
  setMirror({ gateways });
}

export function applyAgentKinds({ host, kinds }: HostAgentKinds): void {
  set((state) => ({ agentKinds: { ...state.agentKinds, [hostId(host)]: kinds } }));
}

/** The sidebar's host filter; `null` shows every host. */
export function setHostFilter(id: string | null): void {
  set({ hostFilter: id });
}

/** The planes the sidebar lists: every host's, or the filtered host's. */
export function visiblePlanes(state: Pick<State, "planes" | "hostFilter">): ShownPlane[] {
  const filter = state.hostFilter;
  return filter === null
    ? state.planes.planes
    : state.planes.planes.filter((plane) => hostId(plane.host) === filter);
}

export function applySession({ id, session }: SessionEvent): void {
  const state = get();
  const previous = state.sessions[id];
  if (!session) {
    closedSessions.add(id);
    if (!previous) return;
    const { [id]: _, ...sessions } = state.sessions;
    set({ sessions, activeTab: activeAfterClosing(state, previous.planeId, id) });
    openLauncherIfEmpty(previous.planeId);
    return;
  }
  const activeTab =
    state.activeTab[session.planeId] !== undefined
      ? state.activeTab
      : { ...state.activeTab, [session.planeId]: id };
  set({ sessions: { ...state.sessions, [id]: session }, activeTab });
}

export function applyAgent({ agentSession, agent }: AgentEvent): void {
  set((state) => {
    const { [agentSession]: _, ...agents } = state.agents;
    return { agents: agent ? { ...agents, [agentSession]: agent } : agents };
  });
}

export function applyCreate({ job, id, create }: CreateEvent): void {
  const state = get();
  const previous = state.creates[id];
  if (!create) {
    if (previous?.job !== job) return;
    const { [id]: _, ...creates } = state.creates;
    set({ creates });
    return;
  }
  if (previous && previous.job !== job && create.startedAt < previous.startedAt) return;
  set({ creates: { ...state.creates, [id]: create } });
  if (
    previous?.job === job &&
    previous.status.kind === "running" &&
    create.status.kind !== "running"
  ) {
    void onCreateFinished(create);
  }
}

/** Lines a running create logged since. */
export function applyCreateLog({ job, id, text }: CreateLogEvent): void {
  set((state) => {
    const create = state.creates[id];
    if (create?.job !== job) return {};
    const log = create.log ? `${create.log}\n${text}` : text;
    return { creates: { ...state.creates, [id]: { ...create, log } } };
  });
}

export function selectPlane(planeId: string): void {
  set({ selectedPlaneId: planeId, notice: null });
  const state = get();
  if (openable(state, planeId) && tabsOf(state, planeId).length === 0) openLauncher(planeId);
}

export function selectSession(planeId: string, sessionId: number): void {
  selectTab(planeId, sessionId);
}

export function selectTab(planeId: string, id: TabId): void {
  set((state) => ({
    selectedPlaneId: planeId,
    activeTab: { ...state.activeTab, [planeId]: id },
    notice: null,
  }));
}

/** Open a session in the plane: an agent terminal running `agent`, else a regular one. */
export async function openSession(
  planeId = get().selectedPlaneId,
  agent: AgentOpen | null = null,
): Promise<void> {
  if (!planeId || !openable(get(), planeId)) return;
  try {
    const session = await commands.sessionOpen(planeId, agent);
    // Events are authoritative; the reply only fills in when none arrived yet.
    if (!get().sessions[session.id] && !closedSessions.has(session.id)) {
      applySession({ id: session.id, session });
    }
    if (closedSessions.has(session.id)) return;
    set((state) => ({ activeTab: { ...state.activeTab, [planeId]: session.id } }));
  } catch (error) {
    const failure = openFailure(error);
    const live =
      failure.code === "agentLive" && agent?.resume != null && showLiveAgent(agent.resume);
    set({ notice: live ? "That agent session is already running in this tab." : failure.message });
  }
}

/**
 * Resume a past agent session in a new agent terminal of `planeId`, where
 * it ran. One already running somewhere is shown instead: an agent session
 * never runs twice.
 */
export async function resumeAgent(agent: AgentInfo, planeId: string): Promise<void> {
  closeDialog();
  if (showLiveAgent(agent.agentSession)) return;
  await openSession(planeId, { kind: agent.kind, resume: agent.agentSession, cwd: agent.cwd });
}

/** "+", ⌘T and the empty-plane view: what to start in the plane. */
export function openLauncher(planeId = get().selectedPlaneId): void {
  if (!planeId || !openable(get(), planeId)) return;
  set({ dialog: { kind: "launcher", planeId } });
}

/** From the launcher: a regular terminal, or a new agent terminal of `kind`. */
export async function startNewSession(planeId: string, kind: string | null): Promise<void> {
  closeDialog();
  await openSession(planeId, kind === null ? null : { kind, resume: null, cwd: null });
}

/** Close a session, asking first when something other than the shell runs. */
export async function requestCloseSession(sessionId = activeSessionId()): Promise<void> {
  if (sessionId === undefined) return;
  const session = get().sessions[sessionId];
  if (!session) return;
  if (session.status.kind === "running") {
    const busy = await commands.sessionBusy(sessionId).catch(() => null);
    if (busy?.busy) {
      set({
        dialog: {
          kind: "confirmClose",
          sessionId,
          processName: busy.processName ?? "A process",
        },
      });
      return;
    }
  }
  await closeSession(sessionId);
}

/** ⌘W: the active Tab of either kind. */
export function closeActiveTab(): void {
  const state = get();
  const planeId = state.selectedPlaneId;
  const id = activeTabId(state, planeId);
  if (!planeId || id === undefined) return;
  if (typeof id === "number") void requestCloseSession(id);
  else closeFileTab(planeId, id);
}

/** Closes the session for every client of the daemon, not just this tab. */
export async function closeSession(sessionId: number): Promise<void> {
  if (get().dialog?.kind === "confirmClose") set({ dialog: null });
  try {
    await commands.sessionClose(sessionId);
  } catch (error) {
    set({ notice: String(error) });
  }
}

/** The tab's own name, shown apart from the program's title; blank clears it. */
export async function renameSession(sessionId: number, name: string): Promise<void> {
  try {
    const session = await commands.sessionRename(sessionId, name.trim() || null);
    if (get().sessions[sessionId]) applySession({ id: sessionId, session });
  } catch (error) {
    set({ notice: String(error) });
  }
}

export async function restartSession(sessionId: number): Promise<void> {
  try {
    await commands.sessionRestart(sessionId);
  } catch (error) {
    set({ notice: String(error) });
  }
}

export function cycleTab(delta: number): void {
  const state = get();
  const planeId = state.selectedPlaneId;
  if (!planeId) return;
  const tabs = tabsOf(state, planeId);
  if (tabs.length === 0) return;
  const active = activeTabId(state, planeId);
  const index = active === undefined ? -1 : tabs.indexOf(active);
  const next = tabs[(index + delta + tabs.length) % tabs.length];
  if (next !== undefined) selectTab(planeId, next);
}

/**
 * Focus the File tab if it's open; otherwise open it as the plane's preview,
 * in place of the current one.
 */
export function openFileTab(planeId: string, path: string, mode: FileTabMode): void {
  const key = fileTabKey({ path, mode });
  set((state) => {
    const tabs = fileTabsOf(state, planeId);
    const focus = {
      selectedPlaneId: planeId,
      activeTab: { ...state.activeTab, [planeId]: key },
      notice: null,
    };
    if (tabs.some((tab) => fileTabKey(tab) === key)) return focus;
    const tab: FileTab = { planeId, path, mode, pinned: false };
    const preview = tabs.findIndex((t) => !t.pinned);
    const next = preview === -1 ? [...tabs, tab] : tabs.map((t, i) => (i === preview ? tab : t));
    return { ...focus, fileTabs: { ...state.fileTabs, [planeId]: next } };
  });
}

export function pinFileTab(planeId: string, key: FileTabKey): void {
  set((state) => ({
    fileTabs: {
      ...state.fileTabs,
      [planeId]: fileTabsOf(state, planeId).map((tab) =>
        fileTabKey(tab) === key ? { ...tab, pinned: true } : tab,
      ),
    },
  }));
}

export function setFileTabPreview(planeId: string, key: FileTabKey, preview: boolean): void {
  set((state) => ({
    fileTabs: {
      ...state.fileTabs,
      [planeId]: fileTabsOf(state, planeId).map((tab) =>
        fileTabKey(tab) === key ? { ...tab, preview } : tab,
      ),
    },
  }));
}

export function closeFileTab(planeId: string, key: FileTabKey): void {
  set((state) => ({
    activeTab: activeAfterClosing(state, planeId, key),
    fileTabs: {
      ...state.fileTabs,
      [planeId]: fileTabsOf(state, planeId).filter((tab) => fileTabKey(tab) !== key),
    },
  }));
  openLauncherIfEmpty(planeId);
}

export function goToTab(position: number): void {
  const state = get();
  const planeId = state.selectedPlaneId;
  if (!planeId) return;
  const target = sessionsOf(state, planeId)[position - 1];
  if (target) selectSession(planeId, target.id);
}

export function cyclePlane(delta: number): void {
  const rows = visiblePlanes(get());
  if (rows.length === 0) return;
  const index = rows.findIndex((p) => p.id === get().selectedPlaneId);
  const start = index === -1 ? (delta > 0 ? -1 : 0) : index;
  const next = rows[(start + delta + rows.length) % rows.length];
  if (next) selectPlane(next.id);
}

export function goToPlane(position: number): void {
  const target = visiblePlanes(get())[position - 1];
  if (target) selectPlane(target.id);
}

export function toggleCollapsed(planeId: string, collapsed: boolean): void {
  set((state) => ({ collapsed: { ...state.collapsed, [planeId]: collapsed } }));
}

export function setAllCollapsed(collapsed: boolean): void {
  const rows = visiblePlanes(get());
  set({ collapsed: Object.fromEntries(rows.map((p) => [p.id, collapsed])) });
}

export function toggleHostCollapsed(id: string): void {
  set((state) => ({ hostCollapsed: { ...state.hostCollapsed, [id]: !state.hostCollapsed[id] } }));
}

export function setSidebarView(view: SidebarView): void {
  set({ sidebarView: view });
}

export function toggleSidebarView(): void {
  set((state) => ({ sidebarView: state.sidebarView === "planes" ? "recent" : "planes" }));
}

/**
 * Every open session the host filter shows, the latest reply first. A
 * session from a daemon without `lastActiveAt` (0) ranks after the rest.
 */
export function recentSessions(state: Pick<State, "sessions" | "hostFilter">): SessionInfo[] {
  const filter = state.hostFilter;
  return Object.values(state.sessions)
    .filter((session) => filter === null || planeHostId(session.planeId) === filter)
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt || b.seq - a.seq);
}

export function openDialog(dialog: Dialog): void {
  set({ dialog });
}

export function togglePalette(): void {
  set((state) => ({ dialog: state.dialog?.kind === "palette" ? null : { kind: "palette" } }));
}

/** The picker starts on the selected plane's host, else this machine's. */
export function openCreateDialog(): void {
  const state = get();
  const selected = state.selectedPlaneId ? hostOfPlane(state.selectedPlaneId) : null;
  set({
    dialog: {
      kind: "create",
      initial: null,
      failure: null,
      duplicateOf: null,
      host: selected ?? ownLocalHost(state.gateways),
    },
  });
}

/** Branch and id start empty: a branch can't be checked out in two worktrees at once. */
export function openDuplicateDialog(plane: ShownPlane): void {
  set({
    dialog: {
      kind: "create",
      initial: {
        id: "",
        branch: "",
        members: plane.members.map((spec) => ({ spec, branch: null })),
        intent: DEFAULT_BRANCH_INTENT,
        noFetch: false,
        noScripts: false,
      },
      failure: null,
      duplicateOf: plane.id,
      host: plane.host,
    },
  });
}

/** Adds a gateway by URL, or renames one; cc connects to it at once. */
export async function setGateway(url: string, name: string | null): Promise<void> {
  const cc = await commands.gatewaySet(url, name);
  applyCcSettings(cc);
}

export async function removeGateway(url: string): Promise<void> {
  const cc = await commands.gatewayRemove(url);
  applyCcSettings(cc);
}

export async function retryGateway(url: string): Promise<void> {
  await commands.gatewayRetry(url);
}

export async function revealGatewayConfig(): Promise<void> {
  await reportFailure(commands.gatewayRevealConfig());
}

export function closeDialog(): void {
  set({ dialog: null });
}

export function dismissNotice(): void {
  set({ notice: null });
}

/** Open a host's daemon info: its process, paths and last `hello` reply. */
export async function openDaemonInfo(host: string): Promise<void> {
  const key = hostKey(host);
  const info = key ? await commands.daemonInfo(key).catch(() => null) : null;
  set({ dialog: { kind: "daemonInfo", host, info } });
}

export function applyCcSettings(cc: CcSettings): void {
  set({ cc });
  applyAccent(cc.accent, { defaultAccent: cc.defaultAccent });
}

/** Terminal input; dropped while its host isn't connected, as a restart may be under way. */
export function sendInput(sessionId: number, data: string): void {
  const state = get();
  const session = state.sessions[sessionId];
  const host = session ? hostIdOfPlane(state, session.planeId) : null;
  if (host !== null && state.daemons[host] && state.daemons[host].kind !== "connected") return;
  void ptyWrite(sessionId, data).catch(() => undefined);
}

export function applyDaemon({ host, status }: HostDaemonStatus): void {
  setMirror({ daemons: { ...get().daemons, [hostId(host)]: status } });
}

/** Try reaching a host's daemon again now, instead of after the backoff. */
export async function retryDaemon(host: string): Promise<void> {
  const key = hostKey(host);
  if (key) await commands.daemonRetry(key);
}

/** Have the daemon re-read the plane list (also every Retry). */
export async function refresh(): Promise<void> {
  const planeId = shownToolPlaneId();
  if (planeId && get().activeTool === "files") refreshFiles(planeId);
  const selected = get().selectedPlaneId;
  if (selected) applyFileTabsChanged({ planeId: selected });
  await Promise.all([reportFailure(commands.refresh()), planeId && loadSourceControl(planeId)]);
}

/** `mkdir` a draft plane on `host`, then select it, which opens a session. */
export async function createDraft(host: HostKey, id: string): Promise<void> {
  await commands.planeCreateDraft(host, id);
  closeDialog();
  selectPlane(planeKey(host, id));
}

export async function createPlane(
  host: HostKey,
  args: CreateArgs,
  duplicateOf: string | null = null,
): Promise<void> {
  await commands.planeCreate(host, args);
  const key = planeKey(host, args.id);
  if (duplicateOf !== null) {
    set((state) => ({ duplicates: { ...state.duplicates, [key]: duplicateOf } }));
  }
  closeDialog();
  // Not `selectPlane`: the "creating" row may not have arrived yet, and a
  // shell must never start in a half-built plane.
  set({ selectedPlaneId: key, notice: null });
}

export async function cancelCreate(planeId: string): Promise<void> {
  const create = get().creates[planeId];
  if (create) await reportFailure(commands.planeCreateCancel(create.job));
}

/** Forgets the plane's finished create, for every client of the daemon. */
export async function dismissCreate(planeId: string): Promise<void> {
  set((state) => {
    const { [planeId]: _, ...scriptFailed } = state.scriptFailed;
    return { scriptFailed };
  });
  const create = get().creates[planeId];
  if (create) await reportFailure(commands.planeCreateDismiss(create.job));
}

export function zoom(step: 1 | -1 | 0): void {
  set((state) => ({
    fontSize: step === 0 ? DEFAULT_FONT_SIZE : clampFontSize(state.fontSize + step),
  }));
}

/** Clicking the active tool collapses the panel; any other tool opens in it. */
export function selectTool(tool: Tool): void {
  set((state) =>
    state.toolPanelOpen && state.activeTool === tool
      ? { toolPanelOpen: false }
      : { toolPanelOpen: true, activeTool: tool },
  );
}

export function toggleToolPanel(): void {
  set((state) => ({ toolPanelOpen: !state.toolPanelOpen }));
}

export function setToolPanelWidth(width: number): void {
  set({ toolPanelWidth: clampToolPanelWidth(width) });
}

export function setDiffStyle(diffStyle: DiffStyle): void {
  set({ diffStyle });
}

export function setSidebarWidth(width: number): void {
  set({ sidebarWidth: clampSidebarWidth(width) });
}

export async function loadSourceControl(planeId: string): Promise<void> {
  const read = ++sourceControlRead;
  set((state) => ({
    sourceControl: {
      planeId,
      repos: state.sourceControl?.planeId === planeId ? state.sourceControl.repos : null,
      error: null,
      loading: true,
    },
  }));
  try {
    const repos = await commands.planeSourceControl(planeId);
    if (read === sourceControlRead) {
      set({ sourceControl: { planeId, repos, error: null, loading: false } });
    }
  } catch (error) {
    if (read === sourceControlRead) {
      set({ sourceControl: { planeId, repos: null, error: String(error), loading: false } });
    }
  }
}

/** A pushed read wins over any read still in flight. */
export function applySourceControl({ planeId, repos }: SourceControlEvent): void {
  if (get().sourceControl?.planeId !== planeId) return;
  sourceControlRead++;
  set({ sourceControl: { planeId, repos, error: null, loading: false } });
}

/** Keep `planeId`'s Source control current while it's on screen; returns a stop. */
export function watchSourceControl(planeId: string): () => void {
  sourceControlMounts.set(planeId, (sourceControlMounts.get(planeId) ?? 0) + 1);
  syncGitWatch();
  return () => {
    const mounts = (sourceControlMounts.get(planeId) ?? 1) - 1;
    if (mounts > 0) sourceControlMounts.set(planeId, mounts);
    else sourceControlMounts.delete(planeId);
    syncGitWatch();
  };
}

/**
 * What the git watcher should cover: the plane whose Source control is on
 * screen, else the shown one, with its open File tabs.
 */
export function gitWatchTarget(state: State): GitTarget | null {
  const mounted = sourceControlMounts.keys().next().value ?? null;
  const planeId = mounted ?? shownPlaneId(state);
  if (!planeId) return null;
  const fileTabs = [...new Set(fileTabsOf(state, planeId).map((tab) => tab.path))];
  if (mounted === null && fileTabs.length === 0) return null;
  return { planeId, sourceControl: mounted === planeId, fileTabs };
}

/** Re-target the git watcher whenever what it should cover changes; returns a stop. */
export function followGitWatch(): () => void {
  syncGitWatch();
  return useStore.subscribe(syncGitWatch);
}

/** Follow which planes' open File tabs should read again; returns a stop. */
export function onFileTabsSignal(listener: (planeId: string) => void): () => void {
  fileTabListeners.add(listener);
  return () => fileTabListeners.delete(listener);
}

export function applyFileTabsChanged({ planeId }: FileTabsEvent): void {
  for (const listener of fileTabListeners) listener(planeId);
}

export function toggleRepoCollapsed(path: string): void {
  set((state) => ({
    repoCollapsed: { ...state.repoCollapsed, [path]: !state.repoCollapsed[path] },
  }));
}

export function setAllReposCollapsed(collapsed: boolean): void {
  const repos = get().sourceControl?.repos ?? [];
  set((state) => ({
    repoCollapsed: {
      ...state.repoCollapsed,
      ...Object.fromEntries(repos.map((repo) => [repo.path, collapsed])),
    },
  }));
}

export function setFilesExpanded(planeId: string, paths: string[]): void {
  set((state) => ({ filesExpanded: { ...state.filesExpanded, [planeId]: paths } }));
}

/** Follow which folders of which plane Files should list again; returns a stop. */
export function onFilesSignal(listener: (signal: FilesSignal) => void): () => void {
  filesListeners.add(listener);
  return () => filesListeners.delete(listener);
}

export function applyFilesChanged({ planeId, dirs }: FilesEvent): void {
  for (const listener of filesListeners) listener({ planeId, dirs });
}

export function refreshFiles(planeId: string): void {
  for (const listener of filesListeners) listener({ planeId, dirs: "all" });
}

/** Keep `dirs` of `planeId` watched while Files shows them; returns a stop. */
export function watchFiles(planeId: string, dirs: string[]): () => void {
  void commands.planeFilesWatch(planeId, dirs).catch(() => undefined);
  return () => void commands.planeFilesWatch(null, []).catch(() => undefined);
}

export async function openFile(planeId: string, path: string, line?: number): Promise<void> {
  try {
    await commands.planeOpenFile(planeId, path, line ?? null);
  } catch (error) {
    set({ notice: String(error) });
  }
}

export async function openInVscode(planeId: string): Promise<void> {
  try {
    await commands.planeOpenInVscode(planeId);
  } catch (error) {
    set({ notice: String(error) });
  }
}

function clampFontSize(size: number): number {
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, size));
}

function clampToolPanelWidth(width: number): number {
  return clampWidth(width, MIN_TOOL_PANEL_WIDTH, MAX_TOOL_PANEL_WIDTH);
}

function clampSidebarWidth(width: number): number {
  return clampWidth(width, MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH);
}

function clampWidth(width: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, width)));
}

/** The selected plane's last tab closed: offer what to start next, unless a dialog is up. */
function openLauncherIfEmpty(planeId: string): void {
  const state = get();
  if (state.selectedPlaneId !== planeId || state.dialog !== null) return;
  if (tabsOf(state, planeId).length === 0) openLauncher(planeId);
}

/** Select the tab the agent session runs in, if it runs in one. */
/**
 * Whether sessions can start in the plane. One missing from the list was most
 * likely just created and isn't listed yet; the backend knows its root.
 */
function openable(state: State, planeId: string): boolean {
  const host = hostIdOfPlane(state, planeId);
  if (host !== null && isStale(state, host)) return false;
  const plane = findPlane(state, planeId);
  return !plane || plane.kind === "plane" || plane.kind === "draft";
}

/** IPC itself rejects with a string rather than an `OpenError`. */
function openFailure(error: unknown): OpenError {
  return typeof error === "object" && error !== null && "code" in error
    ? (error as OpenError)
    : { code: "other", message: String(error) };
}

function showLiveAgent(agentSession: string): boolean {
  const state = get();
  const session = sessionOfAgent(state, agentSession);
  if (!session) return false;
  selectSession(session.planeId, session.id);
  return true;
}

function activeSessionId(): number | undefined {
  const state = get();
  return activeSession(state, state.selectedPlaneId)?.id;
}

/** `activeTab` once `id` closes: an active Tab hands focus to its neighbour. */
function activeAfterClosing(state: State, planeId: string, id: TabId): Record<string, TabId> {
  const activeTab = { ...state.activeTab };
  if (activeTabId(state, planeId) !== id) return activeTab;
  const tabs = tabsOf(state, planeId);
  const index = tabs.indexOf(id);
  const remaining = tabs.filter((tab) => tab !== id);
  const neighbour = remaining[Math.min(index, remaining.length - 1)];
  if (neighbour !== undefined) activeTab[planeId] = neighbour;
  else delete activeTab[planeId];
  return activeTab;
}

async function onCreateFinished(create: CreateInfo): Promise<void> {
  const { [create.id]: duplicateOf = null, ...duplicates } = get().duplicates;
  set({ duplicates });
  switch (create.status.kind) {
    case "succeeded":
      await reportFailure(commands.planeCreateDismiss(create.job));
      selectPlane(create.id);
      break;
    case "scriptFailed":
      set((state) => ({ scriptFailed: { ...state.scriptFailed, [create.id]: true } }));
      selectPlane(create.id);
      break;
    case "nothingCreated": {
      const { envelope, retryable } = create.status;
      await reportFailure(commands.planeCreateDismiss(create.job));
      if (get().selectedPlaneId === create.id) set({ selectedPlaneId: null });
      set({
        dialog: {
          kind: "create",
          initial: create.args ?? emptyCreateArgs(planeName(create.id)),
          failure: {
            envelope,
            log: envelope?.error === "create_aborted" ? create.log : null,
            retryable,
          },
          duplicateOf,
          host: hostOfPlane(create.id),
        },
      });
      break;
    }
    default:
      break;
  }
}

/** A create cc didn't start this launch still reopens with its plane's id. */
function emptyCreateArgs(id: string): CreateArgs {
  return { id, branch: "", members: [], intent: "resolve", noFetch: false, noScripts: false };
}

async function reportFailure(call: Promise<unknown>): Promise<void> {
  try {
    await call;
  } catch (error) {
    set({ notice: String(error) });
  }
}

function syncGitWatch(): void {
  const target = gitWatchTarget(get());
  const json = JSON.stringify(target);
  if (json === gitWatchSent) return;
  gitWatchSent = json;
  void commands.planeGitWatch(target).catch(() => undefined);
}

/** The plane the open tool is showing, or `null` when no tool is on screen. */
function shownToolPlaneId(): string | null {
  const state = get();
  if (!state.toolPanelOpen) return null;
  const view = toolPanelView(state);
  return view.screen === null ? view.planeId : null;
}

function emptyPlanes(): MergedPlanes {
  return {
    status: { kind: "loading" },
    planesDir: null,
    planesDirExists: false,
    refreshedAt: null,
    envWarning: null,
    planes: [],
  };
}

/** Sets mirrored host state and derives the merged plane list from it. */
function setMirror(partial: Partial<Pick<State, "hostPlanes" | "gateways" | "daemons">>): void {
  set((state) => {
    const next = { ...state, ...partial };
    return { ...partial, planes: mergePlanes(next) };
  });
}

/**
 * Every listed host's planes, sorted by plane id; a host its gateway no
 * longer lists is left out. The first host's directory and status stand for
 * the list.
 */
export function mergePlanes(
  state: Pick<State, "hostPlanes" | "gateways" | "daemons">,
): MergedPlanes {
  const order = allHosts(state.gateways).map(({ host }) => hostId(host.key));
  const ids =
    state.gateways.length > 0
      ? order.filter((id) => state.hostPlanes[id])
      : Object.keys(state.hostPlanes);
  const models = ids.flatMap((id) => {
    const model = state.hostPlanes[id];
    return model ? [model] : [];
  });
  const rank = (host: HostKey) => order.indexOf(hostId(host));
  const planes = models
    .flatMap((model) =>
      model.planes.map((row) => ({
        ...row,
        host: model.host,
        stale: isStale(state, hostId(model.host)),
      })),
    )
    .sort((a, b) => (a.name === b.name ? rank(a.host) - rank(b.host) : a.name < b.name ? -1 : 1));
  const primary = models[0];
  if (!primary) return emptyPlanes();
  const status = models.some((model) => model.status.kind === "ready")
    ? ({ kind: "ready" } as const)
    : primary.status;
  return {
    status,
    planesDir: primary.planesDir,
    planesDirExists: primary.planesDirExists,
    refreshedAt: primary.refreshedAt,
    envWarning: models.find((model) => model.envWarning)?.envWarning ?? null,
    planes,
  };
}

function hostKey(id: string): HostKey | null {
  const [gateway, host] = id.split("\u001f");
  return gateway !== undefined && host !== undefined ? { gateway, host } : null;
}
