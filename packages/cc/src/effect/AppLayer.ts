import { Layer } from "effect";
import { Socket } from "effect/socket";
import { ViteConfig } from "./Config";
import { DefaultGatewayState } from "./GatewayState";

export const makeAppLayer = () => {
  const config = ViteConfig();

  return DefaultGatewayState.pipe(
    Layer.provide(config),
    Layer.provide(Socket.layerWebSocketConstructorGlobal),
  );
};
