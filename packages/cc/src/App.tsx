import { useAtomValue } from "@effect/atom-react";
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { makeAppLayer } from "./app/AppLayer";
import { gatewayUrl } from "./app/gatewayUrl";
import { gatewayView } from "./shell/gatewayView";
import { Shell } from "./shell/Shell";
import { GatewayState } from "./state/GatewayState";

const runtime = Atom.runtime(makeAppLayer());

export const gatewayStateAtom = runtime.subscriptionRef(
  GatewayState.use((link) => Effect.succeed(link.ref)),
);

export function App() {
  const state = useAtomValue(gatewayStateAtom);

  return <Shell gateway={gatewayView(state)} gatewayUrl={gatewayUrl()} />;
}
