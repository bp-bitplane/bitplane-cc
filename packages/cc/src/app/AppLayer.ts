import { Layer } from "effect";
import { Socket } from "effect/socket";
import { DefaultGatewayState } from "../state/GatewayState";
import { ViteConfig } from "./Config";

export const makeAppLayer = () => {
  const config = ViteConfig();

  return DefaultGatewayState.pipe(
    Layer.provide(config),
    Layer.provide(Socket.layerWebSocketConstructorGlobal),
  );
};
