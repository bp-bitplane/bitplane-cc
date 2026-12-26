import { Layer } from "effect";
import { Socket } from "effect/socket";
import { BrowserCcSettingsState } from "../state/CcSettingsState";
import { DefaultDaemonStates } from "../state/DaemonStates";
import { DefaultGatewayState } from "../state/GatewayState";
import { BrowserUiState } from "../state/UiState";
import { ViteConfig } from "./Config";

export const makeAppLayer = () => {
  const config = ViteConfig();

  const gatewayState = DefaultGatewayState.pipe(
    Layer.provide(config),
    Layer.provide(Socket.layerWebSocketConstructorGlobal),
  );

  const daemonState = DefaultDaemonStates.pipe(
    Layer.provide(config),
    Layer.provide(Socket.layerWebSocketConstructorGlobal),
  );

  return Layer.empty.pipe(
    Layer.provideMerge(daemonState),
    Layer.provideMerge(gatewayState),
    Layer.provideMerge(BrowserUiState),
    Layer.provideMerge(BrowserCcSettingsState),
  );
};
