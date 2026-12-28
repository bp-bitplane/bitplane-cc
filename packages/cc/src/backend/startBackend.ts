import { type Context, Layer, ManagedRuntime } from "effect";
import { Socket } from "effect/socket";
import type { GatewayEndpoint } from "./GatewayEndpoint";
import type { CcSettingsFile } from "./state/CcSettingsFile";
import { type CcSettingsState, DefaultCcSettingsState } from "./state/CcSettingsState";
import { type DaemonStates, DefaultDaemonStates } from "./state/DaemonStates";
import { DefaultGatewayState, type GatewayState } from "./state/GatewayState";

export type BackendServices = CcSettingsState | DaemonStates | GatewayEndpoint | GatewayState;

export interface Backend {
  readonly services: Context.Context<BackendServices>;
  // Closes every connection.
  readonly stop: () => Promise<void>;
}

// Starts cc's connections and state on the platform's hooks; resolves once cc's settings are read.
export async function startBackend(
  platform: Layer.Layer<CcSettingsFile | GatewayEndpoint>,
): Promise<Backend> {
  const runtime = ManagedRuntime.make(
    Layer.mergeAll(DefaultDaemonStates, DefaultCcSettingsState).pipe(
      Layer.provideMerge(DefaultGatewayState),
      Layer.provide(Socket.layerWebSocketConstructorGlobal),
      Layer.provideMerge(platform),
    ),
  );
  return { services: await runtime.context(), stop: runtime.dispose };
}
