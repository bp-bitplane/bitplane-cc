import { type Context, Effect, Layer, Stream, SubscriptionRef } from "effect";
import { AsyncResult, Atom } from "effect/reactivity";
import type { BackendServices } from "../../backend";
import type { Edits } from "../../backend/settings/draft";
import { CcSettingsState } from "../../backend/state/CcSettingsState";
import { type DaemonState, NotConnected } from "../../backend/state/DaemonState";
import { DaemonStates } from "../../backend/state/DaemonStates";
import { GatewayState } from "../../backend/state/GatewayState";
import type { FileTabs, MarkdownPreviews } from "../state/fileTabs";
import {
  type DiffStyle,
  type SelectedPlane,
  type Tool,
  UiState,
  type UiStateData,
} from "../state/UiState";

const noBackend: Effect.Effect<Context.Context<BackendServices | UiState>> = Effect.die(
  "the frontend runs without a backend",
);

// `startFrontend` replaces this layer with the running backend's services.
export const runtime = Atom.runtime(Layer.effectContext(noBackend));

export const gatewayStateAtom = runtime.subscriptionRef(
  GatewayState.use((state) => Effect.succeed(state.ref)),
);

export const restartHostAtom = runtime.fn(
  ({ hostId, update }: { readonly hostId: string; readonly update?: boolean }) =>
    GatewayState.use((gateway) => gateway.restartHost(hostId, update)),
);

// Saves a host's icon to the gateway's config; null removes it.
export const setHostIconAtom = runtime.fn(
  ({ hostId, icon }: { readonly hostId: string; readonly icon: string | null }) =>
    GatewayState.use((gateway) => gateway.setIcon(hostId, icon)),
);

export const retryGatewayAtom = runtime.fn(() => GatewayState.use((gateway) => gateway.retryNow));

// One atom per host: the daemon state DaemonStates holds for it now, undefined while
// it holds none. A host that's removed and re-added gets a new daemon state.
export const daemonStateAtom = Atom.family((hostId: string) =>
  runtime.atom(
    Stream.unwrap(
      DaemonStates.useSync(({ state }) =>
        SubscriptionRef.changes(state).pipe(
          Stream.map((states) => states.get(hostId)),
          Stream.changesWith((a, b) => a === b),
          Stream.switchMap((daemon) =>
            daemon === undefined ? Stream.succeed(undefined) : SubscriptionRef.changes(daemon.ref),
          ),
        ),
      ),
    ),
  ),
);

// One atom per host: the attachments of its sessions' terminals, undefined while
// DaemonStates holds no daemon state for it.
export const attachmentsAtom = Atom.family((hostId: string) =>
  runtime.atom(
    Stream.unwrap(
      DaemonStates.useSync(({ state }) =>
        SubscriptionRef.changes(state).pipe(
          Stream.map((states) => states.get(hostId)?.attachments),
          Stream.changesWith((a, b) => a === b),
        ),
      ),
    ),
  ),
);

// One atom per host: its tool panel's data, undefined while DaemonStates holds
// no daemon state for it.
export const planeToolsAtom = Atom.family((hostId: string | null) =>
  runtime.atom(
    Stream.unwrap(
      DaemonStates.useSync(({ state }) =>
        SubscriptionRef.changes(state).pipe(
          // No host is selected: nothing to follow.
          Stream.map((states) => (hostId === null ? undefined : states.get(hostId)?.planeTools)),
          Stream.changesWith((a, b) => a === b),
          Stream.switchMap((tools) =>
            tools === undefined ? Stream.succeed(undefined) : SubscriptionRef.changes(tools.ref),
          ),
        ),
      ),
    ),
  ),
);

// One atom per host: its Settings page, undefined while DaemonStates holds no daemon state for it.
export const hostSettingsAtom = Atom.family((hostId: string) =>
  runtime.atom(
    Stream.unwrap(
      DaemonStates.useSync(({ state }) =>
        SubscriptionRef.changes(state).pipe(
          Stream.map((states) => states.get(hostId)?.hostSettings),
          Stream.changesWith((a, b) => a === b),
          Stream.switchMap((page) =>
            page === undefined ? Stream.succeed(undefined) : SubscriptionRef.changes(page.ref),
          ),
        ),
      ),
    ),
  ),
);

export const loadHostSettingsAtom = hostFn((daemon) => daemon.hostSettings.load);

export const editHostSettingsAtom = hostFn((daemon, { edits }: { readonly edits: Edits }) =>
  daemon.hostSettings.setEdits(edits),
);

export const saveHostSettingsAtom = hostFn((daemon) => daemon.hostSettings.save);

export const discardHostSettingsAtom = hostFn((daemon) => daemon.hostSettings.discard);

export const ccSettingsAtom = runtime.subscriptionRef(
  CcSettingsState.use((cc) => Effect.succeed(cc.ref)),
);

export const setAccentAtom = runtime.fn((accent: string) =>
  CcSettingsState.use((cc) => cc.setAccent(accent)),
);

// `name` null goes back to the URL's host.
export const setGatewayNameAtom = runtime.fn(
  ({ url, name }: { readonly url: string; readonly name: string | null }) =>
    CcSettingsState.use((cc) => cc.setGatewayName(url, name)),
);

// The attachments of every host the gateway lists, by host id.
export const attachmentsByHostAtom = Atom.make((get) => {
  const gateway = get(gatewayStateAtom);
  const hosts = AsyncResult.isSuccess(gateway) ? (gateway.value.hosts ?? []) : [];
  return new Map(
    hosts.map((host) => {
      const result = get(attachmentsAtom(host.id));
      return [host.id, AsyncResult.isSuccess(result) ? result.value : undefined] as const;
    }),
  );
});

// The daemon state of every host the gateway lists, by host id.
export const daemonStatesAtom = Atom.make((get) => {
  const gateway = get(gatewayStateAtom);
  const hosts = AsyncResult.isSuccess(gateway) ? (gateway.value.hosts ?? []) : [];
  return new Map(hosts.map((host) => [host.id, get(daemonStateAtom(host.id))] as const));
});

// The actions on a host's daemon state; each result holds the last attempt's outcome.
export const openSessionAtom = hostFn((daemon, params: Parameters<DaemonState["openSession"]>[0]) =>
  daemon.openSession(params),
);

export const retryDaemonAtom = hostFn((daemon) => daemon.retryNow);

export const closeSessionAtom = hostFn(
  (daemon, params: Parameters<DaemonState["closeSession"]>[0]) => daemon.closeSession(params),
);

export const renameSessionAtom = hostFn(
  (daemon, params: Parameters<DaemonState["renameSession"]>[0]) => daemon.renameSession(params),
);

export const restartSessionAtom = hostFn(
  (daemon, params: Parameters<DaemonState["restartSession"]>[0]) => daemon.restartSession(params),
);

export const sessionBusyAtom = hostFn((daemon, params: Parameters<DaemonState["sessionBusy"]>[0]) =>
  daemon.sessionBusy(params),
);

export const refreshPlanesAtom = hostFn((daemon) => daemon.refreshPlanes);

export const planeProjectsAtom = hostFn((daemon) => daemon.planeProjects);

export const createPlaneAtom = hostFn((daemon, params: Parameters<DaemonState["createPlane"]>[0]) =>
  daemon.createPlane(params),
);

export const createDraftAtom = hostFn((daemon, params: Parameters<DaemonState["createDraft"]>[0]) =>
  daemon.createDraft(params),
);

export const dispatchPlaneAtom = hostFn(
  (daemon, params: Parameters<DaemonState["dispatchPlane"]>[0]) => daemon.dispatchPlane(params),
);

export const cancelJobAtom = hostFn((daemon, { job }: { readonly job: string }) =>
  daemon.cancelJob(job),
);

export const dismissJobAtom = hostFn((daemon, { job }: { readonly job: string }) =>
  daemon.dismissJob(job),
);

// `job` null stops following the watched job's log.
export const watchJobAtom = hostFn((daemon, { job }: { readonly job: string | null }) =>
  daemon.watchJob(job),
);

export const showPlaneToolsAtom = hostFn(
  (daemon, { target }: { readonly target: Parameters<DaemonState["planeTools"]["show"]>[0] }) =>
    daemon.planeTools.show(target),
);

export const setFilesExpandedAtom = hostFn(
  (daemon, { expanded }: { readonly expanded: readonly string[] }) =>
    daemon.planeTools.setExpanded(expanded),
);

export const refreshGitAtom = hostFn((daemon) => daemon.planeTools.refreshGit);

export const refreshFilesAtom = hostFn((daemon) => daemon.planeTools.refreshFiles);

// The repo paths whose Source control sections are collapsed, kept in memory only.
export const collapsedReposAtom = Atom.make<ReadonlySet<string>>(new Set<string>()).pipe(
  Atom.keepAlive,
);

// Which file tabs show their Markdown rendered or as source, kept in memory only.
export const markdownPreviewAtom = Atom.make<MarkdownPreviews>({}).pipe(Atom.keepAlive);

export const uiStateAtom = runtime.subscriptionRef(UiState.use((ui) => Effect.succeed(ui.ref)));

export const selectPlaneAtom = runtime.fn((plane: SelectedPlane | null) =>
  UiState.use((ui) => ui.select(plane)),
);

export const setActiveTabAtom = runtime.fn(
  ({ plane, session }: { readonly plane: SelectedPlane; readonly session: string | null }) =>
    UiState.use((ui) => ui.setActiveTab(plane, session)),
);

export const setHostFilterAtom = runtime.fn((hostId: string | null) =>
  UiState.use((ui) => ui.setHostFilter(hostId)),
);

export const setSidebarViewAtom = runtime.fn((view: UiStateData["sidebarView"]) =>
  UiState.use((ui) => ui.setSidebarView(view)),
);

export const setToolPanelAtom = runtime.fn(
  (panel: { readonly open: boolean; readonly tool: Tool }) =>
    UiState.use((ui) => ui.setToolPanel(panel)),
);

// Takes `{ update }`: a bare function would be taken for a setter's updater.
export const updateFileTabsAtom = runtime.fn(
  ({ update }: { readonly update: (tabs: FileTabs) => FileTabs }) =>
    UiState.use((ui) => ui.updateFileTabs(update)),
);

export const setDiffStyleAtom = runtime.fn((style: DiffStyle) =>
  UiState.use((ui) => ui.setDiffStyle(style)),
);

export const setToolPanelWidthAtom = runtime.fn((width: number) =>
  UiState.use((ui) => ui.setToolPanelWidth(width)),
);

// An action atom taking `{ hostId, ...params }`, which runs `call` on the host's
// daemon state, or fails with NotConnected while DaemonStates holds none.
function hostFn<P extends object, A, E>(
  call: (daemon: DaemonState, params: P) => Effect.Effect<A, E>,
) {
  return runtime.fn(({ hostId, ...params }: { readonly hostId: string } & P) =>
    onHost(hostId, (daemon) => call(daemon, params as unknown as P)),
  );
}

// Runs `call` on the host's daemon state, or fails with NotConnected while DaemonStates
// holds none.
export const onHost = <A, E>(hostId: string, call: (daemon: DaemonState) => Effect.Effect<A, E>) =>
  DaemonStates.use(({ state }) =>
    Effect.gen(function* () {
      const daemon = (yield* SubscriptionRef.get(state)).get(hostId);
      if (daemon === undefined) return yield* new NotConnected({ hostId });
      return yield* call(daemon);
    }),
  );
