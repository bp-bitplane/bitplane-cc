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
  uiStateAtom,
  watchJobAtom,
} from "./app/atoms";
import { gatewayUrl } from "./app/gatewayUrl";
import { bannersView } from "./shell/bannersView";
import { daemonView } from "./shell/daemonView";
import { gatewayView } from "./shell/gatewayView";
import { mainView } from "./shell/mainView";
import { Shell } from "./shell/Shell";
import { DEFAULT_UI_STATE } from "./state/UiState";

export function App() {
  const gatewayResult = useAtomValue(gatewayStateAtom);
  const daemonResults = useAtomValue(daemonStatesAtom);
  const ui = AsyncResult.getOrElse(useAtomValue(uiStateAtom), () => DEFAULT_UI_STATE);
  const [opened, openSession] = useAtom(openSessionAtom);
  const selectPlane = useAtomSet(selectPlaneAtom);
  const refreshPlanes = useAtomSet(refreshPlanesAtom);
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
      gateway={gateway}
      daemons={new Map([...daemonResults].map(([hostId, d]) => [hostId, daemonView(d)]))}
      gatewayUrl={gatewayUrl()}
      main={main}
      banners={bannersView({
        gateway: AsyncResult.isSuccess(gatewayResult) ? gatewayResult.value : undefined,
        daemons,
        ui,
        notice: failure && `Couldn't start the session: ${Cause.pretty(failure.cause)}`,
      })}
      selected={ui.selected}
      onSelect={selectPlane}
      onStart={(hostId, plane, item) =>
        openSession({ hostId, root: plane.root, plane: plane.plane, agent: item.agent })
      }
      actions={{
        onRetry: (hostId) => refreshPlanes({ hostId }),
        onRestartHost: (hostId) => restartHost({ hostId }),
        onCancelJob: (hostId, job) => cancelJob({ hostId, job }),
        onDismissJob: (hostId, job) => dismissJob({ hostId, job }),
        onDismissNotice: () => setDismissed(failure),
      }}
    />
  );
}
