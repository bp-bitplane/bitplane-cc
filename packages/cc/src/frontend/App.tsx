import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Cause, Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useState } from "react";
import type { DaemonStateData } from "../backend/state/DaemonState";
import { gatewayName } from "../backend/utils/gatewayUrl";
import {
  attachmentsByHostAtom,
  cancelJobAtom,
  ccSettingsAtom,
  closeSessionAtom,
  collapsedReposAtom,
  daemonStatesAtom,
  dismissJobAtom,
  gatewayStateAtom,
  markdownPreviewAtom,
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
import { Dialogs } from "./dialogs/Dialogs";
import type { DialogState } from "./dialogs/dialogState";
import { type PaletteAction, paletteView } from "./dialogs/paletteView";
import { useCreatePlane } from "./dialogs/useCreatePlane";
import { fileTargetOf } from "./file-tab/fileTarget";
import { useFileReader } from "./file-tab/useFileReader";
import { detectPlatform } from "./keymap";
import { type FrontendPlatform, useLiveFlag } from "./platform";
import { SettingsScreen } from "./settings/SettingsScreen";
import { CC_PAGE } from "./settings/settingsView";
import { bannersView } from "./shell/bannersView";
import { daemonView, type PlaneView } from "./shell/daemonView";
import { gatewayView } from "./shell/gatewayView";
import type { LauncherItem } from "./shell/launcherView";
import { mainView } from "./shell/mainView";
import { Shell } from "./shell/Shell";
import { envWarning, hostsView, planeAfter, recentView, shownPlanes } from "./shell/sidebarView";
import {
  activeAfterClosing,
  activeTabOf,
  type PlaneTabRef,
  paneView,
  planeTabAfter,
  planeTabAt,
} from "./shell/tabsView";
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
import { useShortcuts } from "./useShortcuts";

const platform = detectPlatform();

export function App({
  platform: { openLinkExternally, pickFolder, titlebarInset },
  gatewayUrl,
}: {
  platform: FrontendPlatform;
  gatewayUrl: string;
}) {
  const gatewayResult = useAtomValue(gatewayStateAtom);
  const daemonResults = useAtomValue(daemonStatesAtom);
  const attachments = useAtomValue(attachmentsByHostAtom);
  const ui = AsyncResult.getOrElse(useAtomValue(uiStateAtom), () => DEFAULT_UI_STATE);
  const cc = AsyncResult.getOrElse(useAtomValue(ccSettingsAtom), () => undefined);
  const openSession = useAtomSet(openSessionAtom, { mode: "promiseExit" });
  const closeSession = useAtomSet(closeSessionAtom, { mode: "promiseExit" });
  const renameSession = useAtomSet(renameSessionAtom, { mode: "promiseExit" });
  const restartSession = useAtomSet(restartSessionAtom, { mode: "promiseExit" });
  const sessionBusy = useAtomSet(sessionBusyAtom, { mode: "promiseExit" });
  const selectPlane = useAtomSet(selectPlaneAtom);
  const refreshPlanes = useAtomSet(refreshPlanesAtom);
  const setActiveTab = useAtomSet(setActiveTabAtom);
  const setHostFilter = useAtomSet(setHostFilterAtom);
  const setSidebarView = useAtomSet(setSidebarViewAtom);
  const restartHost = useAtomSet(restartHostAtom, { mode: "promiseExit" });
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
  const inset = useLiveFlag(titlebarInset);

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
  const close = async (hostId: string, session: string) => {
    const daemon = daemonViews.get(hostId);
    const next = daemon && activeAfterClosing(daemon, ui.activeTab[hostId], session);
    const exit = await closeSession({ hostId, session });
    report("Couldn't close the session")(exit);
    if (Exit.isSuccess(exit) && next)
      setActiveTab({ plane: { hostId, planeId: next.planeId }, session: next.session });
  };
  // Asks first when something other than the shell runs in it.
  const requestClose = async (hostId: string, session: string) => {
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
    settings: () =>
      setDialog((open) => (open?.kind === "settings" ? null : { kind: "settings", page: CC_PAGE })),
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

  // A dialog over the window, or nested over Settings.
  const dialogs = (shown: DialogState | null, onClose: () => void) => (
    <Dialogs
      dialog={shown}
      palette={
        shown?.kind === "palette"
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
      gatewayUrl={gatewayUrl}
      gatewayHello={gatewayData?.hello}
      platform={platform}
      actions={{
        onClose,
        loadProjects: creates.loadProjects,
        pickFolder,
        onCreate: creates.onCreate,
        onPalette: runPalette,
        onStart: (hostId, plane, item) => start(hostId, plane, item.agent),
        onCloseSession: close,
        onRestartHost: (hostId, update) =>
          restartHost({ hostId, update }).then(
            report(`Couldn't ${update ? "update" : "restart"} the session daemon`),
          ),
      }}
    />
  );

  return (
    <>
      <Shell
        hosts={hosts}
        daemons={daemonViews}
        recent={recentView({ hosts: hosts.shown.map((h) => h.id), daemons: daemonViews, now })}
        sidebarView={ui.sidebarView}
        envWarning={envWarning(hosts, daemons)}
        gatewayUrl={gatewayUrl}
        gatewayName={gatewayName(gatewayUrl, cc?.gateways ?? [])}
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
        titlebarInset={inset}
        terminals={{ live: liveSessions(daemons), attachments }}
        fileTabs={planeTabs}
        fileTab={fileTab}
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
          onOpenUrl: openLinkExternally,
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
          onSettings: () => setDialog({ kind: "settings", page: CC_PAGE }),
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
      {dialog?.kind === "settings" ? (
        <SettingsScreen
          page={dialog.page}
          gatewayUrl={gatewayUrl}
          gateway={gatewayData}
          daemons={daemons}
          hosts={hosts}
          setDialog={setDialog}
        >
          {dialogs(dialog.nested ?? null, () => setDialog({ ...dialog, nested: undefined }))}
        </SettingsScreen>
      ) : (
        dialogs(dialog, closeDialog)
      )}
    </>
  );
}

// The time now, again every `every` ms.
function useNow(every: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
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
