import { useAtom, useAtomValue } from "@effect/atom-react";
import { Cause } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { daemonStatesAtom, gatewayStateAtom, openSessionAtom } from "./app/atoms";
import { gatewayUrl } from "./app/gatewayUrl";
import { daemonView } from "./shell/daemonView";
import { gatewayView } from "./shell/gatewayView";
import { Shell } from "./shell/Shell";

export function App() {
  const gateway = useAtomValue(gatewayStateAtom);
  const daemons = useAtomValue(daemonStatesAtom);
  const [opened, openSession] = useAtom(openSessionAtom);
  // The failure the user dismissed, so the banner stays gone until the next one.
  const [dismissed, setDismissed] = useState<unknown>();
  const failure = AsyncResult.isFailure(opened) && opened !== dismissed ? opened : undefined;

  return (
    <Shell
      gateway={gatewayView(gateway)}
      daemons={new Map([...daemons].map(([hostId, daemon]) => [hostId, daemonView(daemon)]))}
      gatewayUrl={gatewayUrl()}
      notice={failure && `Couldn't start the session: ${Cause.pretty(failure.cause)}`}
      onDismissNotice={() => setDismissed(failure)}
      onStart={(hostId, plane, item) =>
        openSession({ hostId, params: { root: plane.root, plane: plane.plane, agent: item.agent } })
      }
    />
  );
}
