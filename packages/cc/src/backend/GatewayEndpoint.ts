import { Context, type Effect, Schema } from "effect";

// The gateway couldn't be started or reached; `message` says why.
export class GatewayUnavailable extends Schema.TaggedError<GatewayUnavailable>()(
  "GatewayUnavailable",
  { message: Schema.String },
) {}

// The gateway the backend connects to, a platform hook.
export class GatewayEndpoint extends Context.Service<
  GatewayEndpoint,
  {
    // `http(s)://` or `ws(s)://`, as cc's settings and the UI name it.
    readonly url: string;
    // Runs before every connection attempt: an on-demand gateway exits when idle.
    readonly ready: Effect.Effect<void, GatewayUnavailable>;
  }
>()("bitplane/GatewayEndpoint") {}

export const webSocketUrl = (gatewayUrl: string, path: string) =>
  `${gatewayUrl.replace(/^http/, "ws").replace(/\/+$/, "")}${path}`;
