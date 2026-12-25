import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Cause } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useState } from "react";
import {
  cancelJobAtom,
  daemonStatesAtom,
  dismissJobAtom,
  gatewayStateAtom,
  openSessionAtom,
  refreshPlanesAtom,
  restartHostAtom,
  selectPlaneAtom,
  setActiveTabAtom,
  setHostFilterAtom,
  setSidebarViewAtom,
  uiStateAtom,
  watchJobAtom,
} from "./app/atoms";
import { gatewayUrl } from "./app/gatewayUrl";
import { detectPlatform } from "./keymap";
import { bannersView } from "./shell/bannersView";
import { daemonView } from "./shell/daemonView";
import { gatewayView } from "./shell/gatewayView";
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
  const [opened, openSession] = useAtom(openSessionAtom);
  const selectPlane = useAtomSet(selectPlaneAtom);
  const refreshPlanes = useAtomSet(refreshPlanesAtom);
  const setActiveTab = useAtomSet(setActiveTabAtom);
  const setHostFilter = useAtomSet(setHostFilterAtom);
  const setSidebarView = useAtomSet(setSidebarViewAtom);
  const restartHost = useAtomSet(restartHostAtom);
  const cancelJob = useAtomSet(cancelJobAtom);
  const dismissJob = useAtomSet(dismissJobAtom);
  const watchJob = useAtomSet(watchJobAtom);
  // The failure the user dismissed, so the banner stays gone until the next one.
  const [dismissed, setDismissed] = useState<unknown>();
  const failure = AsyncResult.isFailure(opened) && opened !== dismissed ? opened : undefined;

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
  const selectIf = (plane: SelectedPlane | undefined) => plane && selectPlane(plane);

  useShortcuts(platform, {
    nextPlane: () => selectIf(planeAfter(planes, ui.selected, 1)),
    prevPlane: () => selectIf(planeAfter(planes, ui.selected, -1)),
    planeN: (digit) => selectIf(planes[digit - 1]),
    refresh: () => {
      for (const host of hosts.shown) refreshPlanes({ hostId: host.id });
    },
    sidebarView: () => setSidebarView(ui.sidebarView === "planes" ? "recent" : "planes"),
  });

  // The create on screen streams its log.
  const [watchedHost, watchedJob] =
    main.screen === "creating" || main.screen === "createFailed" ? [main.hostId, main.job.id] : [];
  useEffect(() => {
    if (watchedHost === undefined || watchedJob === undefined) return;
    watchJob({ hostId: watchedHost, job: watchedJob });
    return () => watchJob({ hostId: watchedHost, job: null });
  }, [watchedHost, watchedJob, watchJob]);

  return (
    <Shell
      hosts={hosts}
      daemons={daemonViews}
      recent={recentView({ hosts: hosts.shown.map((h) => h.id), daemons: daemonViews, now })}
      sidebarView={ui.sidebarView}
      gatewayUrl={gatewayUrl()}
      main={main}
      banners={bannersView({
        gateway: gatewayData,
        daemons,
        ui,
        notice: failure && `Couldn't start the session: ${Cause.pretty(failure.cause)}`,
      })}
      selected={ui.selected}
      activeTab={ui.activeTab}
      platform={platform}
      onStart={(hostId, plane, item) =>
        openSession({ hostId, root: plane.root, plane: plane.plane, agent: item.agent })
      }
      actions={{
        onRetry: (hostId) => refreshPlanes({ hostId }),
        onRestartHost: (hostId) => restartHost({ hostId }),
        onCancelJob: (hostId, job) => cancelJob({ hostId, job }),
        onDismissJob: (hostId, job) => dismissJob({ hostId, job }),
        onDismissNotice: () => setDismissed(failure),
        onViewChange: setSidebarView,
        onHostFilter: setHostFilter,
        onSelect: selectPlane,
        onSelectSession: (plane, session) => {
          selectPlane(plane);
          setActiveTab({ plane, session });
        },
      }}
    />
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
