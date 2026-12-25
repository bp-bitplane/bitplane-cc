import { Context, Layer } from "effect";
import { gatewayUrl } from "../gateway";

export class Config extends Context.Service<Config, { gatewayUrl: string }>()("bitplane/Config") {}

export const ViteConfig = () =>
  Layer.succeed(Config, {
    gatewayUrl: gatewayUrl(),
  });
