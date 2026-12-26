import { agentKindName } from "@bitplane/ui/patterns";
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Cause, Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useState } from "react";
import { AdjutantTab } from "./adjutant/AdjutantTab";
import { AdjutantSender, tabKey } from "./adjutant/useAdjutantSession";
import {
  attachmentsByHostAtom,
  cancelJobAtom,
  closeAdjutantAtom,
  closeSessionAtom,
  collapsedReposAtom,
  daemonStatesAtom,
  dismissJobAtom,
  gatewayStateAtom,
  markdownPreviewAtom,
  openAdjutantAtom,
  openSessionAtom,
  planeToolsAtom,
  refreshFilesAtom,
  refreshGitAtom,
  refreshPlanesAtom,
  renameSessionAtom,
  restartHostAtom,
  restartSessionAtom,
  retryDaemonAtom,
  retryGatewayAtom,
  selectPlaneAtom,
  sessionBusyAtom,
  setActiveTabAtom,
  setDiffStyleAtom,
  setFilesExpandedAtom,
  setHostFilterAtom,
  setSidebarViewAtom,
  setToolPanelAtom,
  setToolPanelWidthAtom,
  showPlaneToolsAtom,
  uiStateAtom,
  updateFileTabsAtom,
  watchJobAtom,
} from "./app/atoms";
import { gatewayUrl } from "./app/gatewayUrl";
import { Dialogs } from "./dialogs/Dialogs";
import type { DialogState } from "./dialogs/dialogState";
import { type PaletteAction, paletteView } from "./dialogs/paletteView";
import { useCreatePlane } from "./dialogs/useCreatePlane";
import { fileTargetOf } from "./file-tab/fileTarget";
import { useFileReader } from "./file-tab/useFileReader";
import { detectPlatform } from "./keymap";
import { bannersView } from "./shell/bannersView";
import { daemonView, type PlaneView } from "./shell/daemonView";
import { gatewayView } from "./shell/gatewayView";
import type { LauncherItem } from "./shell/launcherView";
import { mainView } from "./shell/mainView";
import { Shell } from "./shell/Shell";
import { hostsView, planeAfter, recentView, shownPlanes } from "./shell/sidebarView";
import {
  activeAfterClosing,
  activeTabOf,
  type PlaneTabRef,
  paneView,
  planeTabAfter,
  planeTabAt,
} from "./shell/tabsView";
import type { DaemonStateData } from "./state/DaemonState";
import {
  activateFileTab,
  closeFileTab,
  type FileTabs,
  fileTabKey,
  keepOpenPreviews,
  markdownPreviewOf,
  openFileTab,
  type PlaneFileTabs,
  pinFileTab,
  planeFileTabs,
  setMarkdownPreview,
} from "./state/fileTabs";
import { DEFAULT_UI_STATE, type SelectedPlane, type Tool } from "./state/UiState";
import { toolPanelView } from "./tools/toolPanelView";
import { pickTool } from "./tools/tools";
import { useShownPlaneTools } from "./tools/useShownPlaneTools";
import { useNow } from "./useNow";
import { useShortcuts } from "./useShortcuts";

const platform = detectPlatform();

/** What a desktop shell adds to the browser cc. */
export interface ShellCapabilities {
  /** A native folder picker; resolves `null` when cancelled. */
  pickFolder?: () => Promise<string | null>;
}

export function App({ pickFolder }: ShellCapabilities = {}) {
  const gatewayResult = useAtomValue(gatewayStateAtom);
  const daemonResults = useAtomValue(daemonStatesAtom);
  const attachments = useAtomValue(attachmentsByHostAtom);
  const ui = AsyncResult.getOrElse(useAtomValue(uiStateAtom), () => DEFAULT_UI_STATE);
  const openSession = useAtomSet(openSessionAtom, { mode: "promiseExit" });
  const closeSession = useAtomSet(closeSessionAtom, { mode: "promiseExit" });
  const openAdjutant = useAtomSet(openAdjutantAtom, { mode: "promiseExit" });
  const closeAdjutant = useAtomSet(closeAdjutantAtom, { mode: "promiseExit" });
  const renameSession = useAtomSet(renameSessionAtom, { mode: "promiseExit" });
  const restartSession = useAtomSet(restartSessionAtom, { mode: "promiseExit" });
  const sessionBusy = useAtomSet(sessionBusyAtom, { mode: "promiseExit" });
  const selectPlane = useAtomSet(selectPlaneAtom);
  const refreshPlanes = useAtomSet(refreshPlanesAtom);
  const setActiveTab = useAtomSet(setActiveTabAtom);
  const setHostFilter = useAtomSet(setHostFilterAtom);
  const setSidebarView = useAtomSet(setSidebarViewAtom);
  const restartHost = useAtomSet(restartHostAtom);
  const retryGateway = useAtomSet(retryGatewayAtom);
  const retryDaemon = useAtomSet(retryDaemonAtom);
  const cancelJob = useAtomSet(cancelJobAtom);
  const dismissJob = useAtomSet(dismissJobAtom);
  const watchJob = useAtomSet(watchJobAtom);
  const showPlaneTools = useAtomSet(showPlaneToolsAtom);
  const setFilesExpanded = useAtomSet(setFilesExpandedAtom);
  const refreshGit = useAtomSet(refreshGitAtom);
  const refreshFiles = useAtomSet(refreshFilesAtom);
  const setToolPanel = useAtomSet(setToolPanelAtom);
  const setToolPanelWidth = useAtomSet(setToolPanelWidthAtom);
  const updateFileTabs = useAtomSet(updateFileTabsAtom);
  const setFileTabs = (update: (tabs: FileTabs) => FileTabs) => updateFileTabs({ update });
  const setDiffStyle = useAtomSet(setDiffStyleAtom);
  const [collapsedRepos, setCollapsedRepos] = useAtom(collapsedReposAtom);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const closeDialog = () => setDialog(null);
  // What last failed, until dismissed.
  const [notice, setNotice] = useState<string>();

  const gateway = gatewayView(gatewayResult);
  const daemons = new Map(
    [...daemonResults].map(([hostId, result]) => [
      hostId,
      AsyncResult.isSuccess(result) ? result.value : undefined,
    ]),
  );
  const planeTabs = ui.selected ? planeFileTabs(ui.fileTabs, ui.selected) : NO_FILE_TABS;
  const currentFileTab = planeTabs.tabs.find((t) => fileTabKey(t) === planeTabs.active);
  const listedMain = mainView({ gateway, daemons, selected: ui.selected });
  // A plane with file tabs but no sessions shows its tab bar.
  const main =
    listedMain.screen === "noSessions" && planeTabs.tabs.length > 0
      ? { ...listedMain, screen: "tabs" as const }
      : listedMain;
  const gatewayData = AsyncResult.isSuccess(gatewayResult) ? gatewayResult.value : undefined;
  const hosts = hostsView({ gateway: gatewayData, daemons, filter: ui.hostFilter });
  const daemonViews = new Map([...daemonResults].map(([hostId, d]) => [hostId, daemonView(d)]));
  const now = useNow(30_000);
  const planes = shownPlanes(hosts, daemonViews);
  const selected = ui.selected;
  const selectedPlane =
    selected && daemonViews.get(selected.hostId)?.planes.find((p) => p.id === selected.planeId);
  const activeId = selected ? ui.activeTab[selected.hostId]?.[selected.planeId] : undefined;
  const activeTab =
    main.screen === "tabs" && selectedPlane ? activeTabOf(selectedPlane, activeId) : undefined;
  const activeSession =
    selected && activeTab && !currentFileTab
      ? { hostId: selected.hostId, session: activeTab.id, label: activeTab.label }
      : null;

  const toolView = toolPanelView(main, selectedPlane ?? undefined);
  const toolsResult = useAtomValue(planeToolsAtom(selected?.hostId ?? null));
  const toolsData = AsyncResult.isSuccess(toolsResult) ? toolsResult.value : undefined;
  // Open file tabs need their plane's git status and watches while the panel is closed too.
  const fileTabPaths = planeTabs.tabs.map((tab) => tab.path);
  const toolTarget =
    toolView.target && (ui.toolPanelOpen || fileTabPaths.length > 0)
      ? { ...toolView.target, files: [...new Set(fileTabPaths)] }
      : null;
  useShownPlaneTools(selected?.hostId, toolTarget, toolsData, showPlaneTools);
  // Data of another plane, until the selected one's arrives, isn't read against.
  const shownTools = toolsData?.target?.planeId === selected?.planeId ? toolsData : undefined;
  const fileReader = useFileReader(selected?.hostId, fileTargetOf(shownTools));
  const [markdownPreviews, setMarkdownPreviews] = useAtom(markdownPreviewAtom);
  useEffect(() => {
    setMarkdownPreviews((previews) => keepOpenPreviews(previews, ui.fileTabs));
  }, [ui.fileTabs, setMarkdownPreviews]);
  const fileTab = currentFileTab && {
    reader: fileReader,
    version: shownTools?.fileVersions.get(currentFileTab.path) ?? 0,
    diffStyle: ui.diffStyle,
    preview: selected
      ? markdownPreviewOf(markdownPreviews, selected, fileTabKey(currentFileTab))
      : undefined,
  };

  const creates = useCreatePlane({ daemons, hosts, selected, dialog, setDialog });

  const report = (what: string) => (exit: Exit.Exit<unknown, unknown>) => {
    if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
      setNotice(`${what}: ${Cause.pretty(exit.cause)}`);
  };
  // The session it opens becomes its plane's active tab.
  const start = async (hostId: string, plane: PlaneView, agent: LauncherItem["agent"]) => {
    const exit = await openSession({ hostId, root: plane.root, plane: plane.plane, agent });
    report("Couldn't start the session")(exit);
    if (Exit.isSuccess(exit)) focusSession({ hostId, planeId: plane.id }, exit.value.id);
  };
  const startAdjutant = async (hostId: string, plane: PlaneView, kind: string) => {
    const params = { hostId, root: plane.root, ...(plane.plane && { plane: plane.plane }), kind };
    const exit = await openAdjutant(params);
    report("Couldn't start the conversation")(exit);
    if (Exit.isSuccess(exit)) focusSession({ hostId, planeId: plane.id }, exit.value.id);
  };
  const adjutantSession = (hostId: string, session: string) =>
    daemons.get(hostId)?.adjutant?.get(session);
  const close = async (hostId: string, session: string) => {
    const daemon = daemonViews.get(hostId);
    const next = daemon && activeAfterClosing(daemon, ui.activeTab[hostId], session);
    const exit: Exit.Exit<unknown, unknown> = adjutantSession(hostId, session)
      ? await closeAdjutant({ hostId, session })
      : await closeSession({ hostId, session });
    report("Couldn't close the session")(exit);
    if (Exit.isSuccess(exit) && next)
      setActiveTab({ plane: { hostId, planeId: next.planeId }, session: next.session });
  };
  // Asks first when something other than the shell runs in it, or its agent is at work.
  const requestClose = async (hostId: string, session: string) => {
    const adjutant = adjutantSession(hostId, session);
    if (adjutant && (adjutant.state !== "idle" || adjutant.background > 0)) {
      const processName = agentKindName(adjutant.kind);
      return setDialog({ kind: "closeSession", hostId, session, processName });
    }
    if (daemons.get(hostId)?.sessions?.get(session)?.status.state === "running") {
      const busy = await sessionBusy({ hostId, session });
      if (Exit.isSuccess(busy) && busy.value.busy) {
        const processName = busy.value.processName ?? "A process";
        return setDialog({ kind: "closeSession", hostId, session, processName });
      }
    }
    await close(hostId, session);
  };
  const openLauncher = () => {
    if (
      selected &&
      selectedPlane &&
      selectedPlane.kind !== "gone" &&
      selectedPlane.kind !== "creating"
    )
      setDialog({ kind: "launcher", ...selected });
  };
  const refreshShown = () => {
    for (const host of hosts.shown) refreshPlanes({ hostId: host.id });
  };
  const refreshTool = (tool: Tool) => {
    if (!selected) return;
    refreshGit({ hostId: selected.hostId });
    if (tool === "files") refreshFiles({ hostId: selected.hostId });
  };
  const pick = (tool: Tool) =>
    setToolPanel(pickTool({ open: ui.toolPanelOpen, tool: ui.activeTool }, tool));
  // A session's tab takes over from the plane's active file tab.
  const focusSession = (plane: SelectedPlane, session: string) => {
    setActiveTab({ plane, session });
    setFileTabs((tabs) => activateFileTab(tabs, plane, null));
  };
  const selectTab = (tab: PlaneTabRef | undefined) => {
    if (!selected || !tab) return;
    if (tab.kind === "session") focusSession(selected, tab.id);
    else setFileTabs((tabs) => activateFileTab(tabs, selected, tab.key));
  };
  const closeFile = (key: string) =>
    selected && setFileTabs((tabs) => closeFileTab(tabs, selected, key));
  const inTabs = main.screen === "tabs" && selectedPlane;
  const toggleSidebarView = () => setSidebarView(ui.sidebarView === "planes" ? "recent" : "planes");
  const selectIf = (plane: SelectedPlane | undefined) => plane && selectPlane(plane);

  useShortcuts(platform, {
    newTab: openLauncher,
    closeTab: () => {
      if (currentFileTab) closeFile(fileTabKey(currentFileTab));
      else if (activeSession) requestClose(activeSession.hostId, activeSession.session);
    },
    nextTab: () => inTabs && selectTab(planeTabAfter(inTabs, planeTabs, activeId, 1)),
    prevTab: () => inTabs && selectTab(planeTabAfter(inTabs, planeTabs, activeId, -1)),
    tabN: (digit) => inTabs && selectTab(planeTabAt(inTabs, planeTabs, digit)),
    nextPlane: () => selectIf(planeAfter(planes, selected, 1)),
    prevPlane: () => selectIf(planeAfter(planes, selected, -1)),
    planeN: (digit) => selectIf(planes[digit - 1]),
    createPlane: creates.openCreate,
    palette: () => setDialog((open) => (open?.kind === "palette" ? null : { kind: "palette" })),
    refresh: () => {
      refreshShown();
      if (ui.toolPanelOpen) refreshTool(ui.activeTool);
    },
    sidebarView: toggleSidebarView,
    toolPanel: () => setToolPanel({ open: !ui.toolPanelOpen, tool: ui.activeTool }),
    sourceControl: () => pick("sourceControl"),
    files: () => pick("files"),
  });

  const runPalette = (action: PaletteAction) => {
    closeDialog();
    switch (action.kind) {
      case "selectPlane":
        return selectPlane(action.plane);
      case "resume":
        return start(action.hostId, action.plane, action.agent);
      case "createPlane":
        return creates.openCreate();
      case "duplicate":
        return creates.openDuplicate(action.plane);
      case "newSession":
        return openLauncher();
      case "closeSession":
        return requestClose(action.hostId, action.session);
      case "refresh":
        return refreshShown();
      case "sidebarView":
        return setSidebarView(action.view);
      case "hostFilter":
        return setHostFilter(action.hostId);
      case "daemonInfo":
        return setDialog({ kind: "daemonInfo", hostId: action.hostId });
    }
  };

  // The create on screen streams its log, and so does the post-create log open over it.
  const [watchedHost, watchedJob] =
    dialog?.kind === "createLog"
      ? [dialog.hostId, dialog.job]
      : main.screen === "creating" || main.screen === "createFailed"
        ? [main.hostId, main.job.id]
        : [];
  useEffect(() => {
    if (watchedHost === undefined || watchedJob === undefined) return;
    watchJob({ hostId: watchedHost, job: watchedJob });
    return () => watchJob({ hostId: watchedHost, job: null });
  }, [watchedHost, watchedJob, watchJob]);

  const shownAdjutant =
    selected && activeTab?.adjutant && !currentFileTab
      ? adjutantSession(selected.hostId, activeTab.id)
      : undefined;
  const shownKey =
    selected && shownAdjutant ? tabKey(selected.hostId, shownAdjutant.id) : undefined;
  // The Adjutant tabs shown so far: they stay loaded, and go on sending what waits in them.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  if (shownKey !== undefined && !opened.has(shownKey)) setOpened(new Set(opened).add(shownKey));
  const senders = [...daemons].flatMap(([hostId, daemon]) =>
    [...(daemon?.adjutant?.values() ?? [])]
      .map((session) => ({ key: tabKey(hostId, session.id), hostId, session }))
      .filter(({ key }) => opened.has(key)),
  );

  return (
    <>
      {senders.map(({ key, hostId, session }) => (
        <AdjutantSender key={key} hostId={hostId} session={session} />
      ))}
      <Shell
        hosts={hosts}
        daemons={daemonViews}
        recent={recentView({ hosts: hosts.shown.map((h) => h.id), daemons: daemonViews, now })}
        sidebarView={ui.sidebarView}
        gatewayUrl={gatewayUrl()}
        main={main}
        banners={bannersView({ gateway: gatewayData, daemons, ui, notice })}
        selected={selected}
        activeTab={ui.activeTab}
        pane={
          selected && activeTab
            ? paneView(daemons.get(selected.hostId), activeTab.id, selectedPlane?.kind === "gone")
            : undefined
        }
        platform={platform}
        terminals={{ live: liveSessions(daemons), attachments }}
        fileTabs={planeTabs}
        fileTab={fileTab}
        adjutantTab={
          selected &&
          selectedPlane &&
          shownAdjutant && (
            <AdjutantTab
              key={shownKey}
              hostId={selected.hostId}
              session={shownAdjutant}
              connected={hosts.hosts.some((h) => h.id === selected.hostId && !h.stale)}
              onNewTab={
                selectedPlane.kind === "gone"
                  ? undefined
                  : () => startAdjutant(selected.hostId, selectedPlane, shownAdjutant.kind)
              }
              onRetryDaemon={() => retryDaemon({ hostId: selected.hostId })}
            />
          )
        }
        tools={{
          open: ui.toolPanelOpen,
          tool: ui.activeTool,
          width: ui.toolPanelWidth,
          view: toolView,
          data: toolsData,
          activeFileTab: currentFileTab,
          collapsed: collapsedRepos,
        }}
        actions={{
          onPickTool: pick,
          onCollapsedChange: setCollapsedRepos,
          onResize: setToolPanelWidth,
          onRefresh: refreshTool,
          onFilesExpanded: (expanded) =>
            selected && setFilesExpanded({ hostId: selected.hostId, expanded }),
          onOpenFile: (tab) => selected && setFileTabs((tabs) => openFileTab(tabs, selected, tab)),
          onRetry: (hostId) => refreshPlanes({ hostId }),
          onCreatePlane: creates.openCreate,
          onNewSession: openLauncher,
          onRestartHost: (hostId) => setDialog({ kind: "confirmRestart", hostId }),
          onRetryGateway: () => retryGateway(),
          onRetryDaemon: (hostId) => retryDaemon({ hostId }),
          onCancelJob: (hostId, job) => cancelJob({ hostId, job }),
          onDismissJob: (hostId, job) => dismissJob({ hostId, job }),
          onViewLog: (hostId, job) => {
            const planeId = selected?.hostId === hostId ? selected.planeId : undefined;
            if (planeId) setDialog({ kind: "createLog", hostId, planeId, job });
          },
          onDismissNotice: () => setNotice(undefined),
          onViewChange: setSidebarView,
          onHostFilter: setHostFilter,
          onSelect: selectPlane,
          onDuplicate: creates.openDuplicate,
          onSelectSession: (plane, session) => {
            selectPlane(plane);
            focusSession(plane, session);
          },
          onSelectFileTab: (key) =>
            selected && setFileTabs((tabs) => activateFileTab(tabs, selected, key)),
          onCloseFileTab: closeFile,
          onPinFileTab: (key) => selected && setFileTabs((tabs) => pinFileTab(tabs, selected, key)),
          onDiffStyleChange: setDiffStyle,
          onFilePreviewChange: (key, preview) =>
            selected &&
            setMarkdownPreviews((previews) => setMarkdownPreview(previews, selected, key, preview)),
          onCloseSession: requestClose,
          onRenameSession: (hostId, session, name) =>
            renameSession({ hostId, session, name }).then(report("Couldn't rename the session")),
          onRestartSession: (hostId, session) =>
            restartSession({ hostId, session }).then(report("Couldn't restart the session")),
        }}
      />
      <Dialogs
        dialog={dialog}
        palette={
          dialog?.kind === "palette"
            ? paletteView({
                hosts,
                daemons: daemonViews,
                selected,
                activeSession,
                sidebarView: ui.sidebarView,
                platform,
              })
            : []
        }
        hosts={hosts}
        daemons={daemonViews}
        states={daemons}
        gatewayUrl={gatewayUrl()}
        gatewayHello={gatewayData?.hello}
        platform={platform}
        actions={{
          onClose: closeDialog,
          loadProjects: creates.loadProjects,
          pickFolder,
          onCreate: creates.onCreate,
          onPalette: runPalette,
          onStart: (hostId, plane, item) =>
            item.adjutant && item.kind
              ? startAdjutant(hostId, plane, item.kind)
              : start(hostId, plane, item.agent),
          onCloseSession: close,
          onRestartHost: (hostId) => restartHost({ hostId }),
        }}
      />
    </>
  );
}

// Each host's session ids, for the hosts whose sessions have loaded.
function liveSessions(
  daemons: ReadonlyMap<string, DaemonStateData | undefined>,
): ReadonlyMap<string, ReadonlySet<string>> {
  const live = new Map<string, ReadonlySet<string>>();
  for (const [hostId, daemon] of daemons) {
    if (daemon?.sessions) live.set(hostId, new Set(daemon.sessions.keys()));
  }
  return live;
}

const NO_FILE_TABS: PlaneFileTabs = { tabs: [], active: null };
