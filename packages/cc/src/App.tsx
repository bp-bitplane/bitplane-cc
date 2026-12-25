import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Cause, Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useState } from "react";
import {
  cancelJobAtom,
  closeSessionAtom,
  daemonStatesAtom,
  dismissJobAtom,
  gatewayStateAtom,
  openSessionAtom,
  refreshPlanesAtom,
  restartHostAtom,
  selectPlaneAtom,
  sessionBusyAtom,
  setActiveTabAtom,
  setHostFilterAtom,
  setSidebarViewAtom,
  uiStateAtom,
  watchJobAtom,
} from "./app/atoms";
import { gatewayUrl } from "./app/gatewayUrl";
import { Dialogs } from "./dialogs/Dialogs";
import type { DialogState } from "./dialogs/dialogState";
import { type PaletteAction, paletteView } from "./dialogs/paletteView";
import { useCreatePlane } from "./dialogs/useCreatePlane";
import { detectPlatform } from "./keymap";
import { bannersView } from "./shell/bannersView";
import { daemonView, type PlaneView } from "./shell/daemonView";
import { gatewayView } from "./shell/gatewayView";
import type { LauncherItem } from "./shell/launcherView";
import { mainView } from "./shell/mainView";
import { Shell } from "./shell/Shell";
import { hostsView, planeAfter, recentView, shownPlanes } from "./shell/sidebarView";
import { DEFAULT_UI_STATE, type SelectedPlane } from "./state/UiState";
import { useShortcuts } from "./useShortcuts";

const platform = detectPlatform();

export function App() {
  const gatewayResult = useAtomValue(gatewayStateAtom);
  const daemonResults = useAtomValue(daemonStatesAtom);
  const ui = AsyncResult.getOrElse(useAtomValue(uiStateAtom), () => DEFAULT_UI_STATE);
  const openSession = useAtomSet(openSessionAtom, { mode: "promiseExit" });
  const closeSession = useAtomSet(closeSessionAtom, { mode: "promiseExit" });
  const sessionBusy = useAtomSet(sessionBusyAtom, { mode: "promiseExit" });
  const selectPlane = useAtomSet(selectPlaneAtom);
  const refreshPlanes = useAtomSet(refreshPlanesAtom);
  const setActiveTab = useAtomSet(setActiveTabAtom);
  const setHostFilter = useAtomSet(setHostFilterAtom);
  const setSidebarView = useAtomSet(setSidebarViewAtom);
  const restartHost = useAtomSet(restartHostAtom);
  const cancelJob = useAtomSet(cancelJobAtom);
  const dismissJob = useAtomSet(dismissJobAtom);
  const watchJob = useAtomSet(watchJobAtom);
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
  const main = mainView({ gateway, daemons, selected: ui.selected });
  const gatewayData = AsyncResult.isSuccess(gatewayResult) ? gatewayResult.value : undefined;
  const hosts = hostsView({ gateway: gatewayData, daemons, filter: ui.hostFilter });
  const daemonViews = new Map([...daemonResults].map(([hostId, d]) => [hostId, daemonView(d)]));
  const now = useNow(30_000);
  const planes = shownPlanes(hosts, daemonViews);
  const selected = ui.selected;
  const selectedPlane =
    selected && daemonViews.get(selected.hostId)?.planes.find((p) => p.id === selected.planeId);
  // The session whose tab is on screen: the plane's last active one, else its first.
  const activeTab =
    main.screen === "tabs" && selected && selectedPlane
      ? (selectedPlane.tabs.find(
          (t) => t.id === ui.activeTab[selected.hostId]?.[selected.planeId],
        ) ?? selectedPlane.tabs[0])
      : undefined;
  const activeSession =
    selected && activeTab
      ? { hostId: selected.hostId, session: activeTab.id, label: activeTab.label }
      : null;

  const creates = useCreatePlane({ daemons, hosts, selected, dialog, setDialog });

  const report = (what: string) => (exit: Exit.Exit<unknown, unknown>) => {
    if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
      setNotice(`${what}: ${Cause.pretty(exit.cause)}`);
  };
  const start = (hostId: string, plane: PlaneView, agent: LauncherItem["agent"]) =>
    openSession({ hostId, root: plane.root, plane: plane.plane, agent }).then(
      report("Couldn't start the session"),
    );
  const close = (hostId: string, session: string) =>
    closeSession({ hostId, session }).then(report("Couldn't close the session"));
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
  const toggleSidebarView = () => setSidebarView(ui.sidebarView === "planes" ? "recent" : "planes");
  const selectIf = (plane: SelectedPlane | undefined) => plane && selectPlane(plane);

  useShortcuts(platform, {
    newTab: openLauncher,
    closeTab: () => activeSession && requestClose(activeSession.hostId, activeSession.session),
    nextPlane: () => selectIf(planeAfter(planes, selected, 1)),
    prevPlane: () => selectIf(planeAfter(planes, selected, -1)),
    planeN: (digit) => selectIf(planes[digit - 1]),
    createPlane: creates.openCreate,
    palette: () => setDialog((open) => (open?.kind === "palette" ? null : { kind: "palette" })),
    refresh: refreshShown,
    sidebarView: toggleSidebarView,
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

  return (
    <>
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
        platform={platform}
        actions={{
          onRetry: (hostId) => refreshPlanes({ hostId }),
          onCreatePlane: creates.openCreate,
          onNewSession: openLauncher,
          onRestartHost: (hostId) => restartHost({ hostId }),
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
          onSelectSession: (plane, session) => {
            selectPlane(plane);
            setActiveTab({ plane, session });
          },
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
        platform={platform}
        actions={{
          onClose: closeDialog,
          loadProjects: creates.loadProjects,
          onCreate: creates.onCreate,
          onPalette: runPalette,
          onStart: (hostId, plane, item) => start(hostId, plane, item.agent),
          onCloseSession: close,
        }}
      />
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
