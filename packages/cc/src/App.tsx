import { useAtomValue } from "@effect/atom-react";
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { makeAppLayer } from "./effect/AppLayer";
import { GatewayState } from "./effect/GatewayState";
import { gatewayUrl } from "./gateway";
import { gatewayView } from "./shell/gatewayView";
import { Shell } from "./shell/Shell";

const runtime = Atom.runtime(makeAppLayer());

export const gatewayStateAtom = runtime.subscriptionRef(
  GatewayState.use((link) => Effect.succeed(link.ref)),
);

export function App() {
  const state = useAtomValue(gatewayStateAtom);

  return <Shell gateway={gatewayView(state)} gatewayUrl={gatewayUrl()} />;
}
