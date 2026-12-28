import { MIN_PROTOCOL_VERSION, PROTOCOL_VERSION } from "@bitplane/protocol";
import {
  GatewayHelloResult,
  GatewayHosts,
  type GatewayHostsRestartParams,
  type GatewayHostsSetIconParams,
} from "@bitplane/protocol/schema";
import { Effect } from "effect";
import { makeRpcClient } from "./RpcClient";
import { type Params, rpcMethods } from "./rpcMethods";

export const CLIENT = { name: "bitplane-cc", version: "0.9.0" };

// A connection to the gateway that has said hello; it closes with its scope.
export const makeGatewayClient = Effect.gen(function* () {
  const rpc = yield* makeRpcClient("/ws");
  const { call, callVoid, event } = rpcMethods(rpc);

  const hello = yield* call("gateway.hello", GatewayHelloResult, {
    protocolVersion: PROTOCOL_VERSION,
    minProtocolVersion: MIN_PROTOCOL_VERSION,
    client: CLIENT,
  });

  return {
    hello,
    closed: rpc.closed,
    hosts: {
      watch: call("gateway.hosts.watch", GatewayHosts),
      // The hosts on every change from now on; the stream ends when the connection closes.
      changed: event("gateway.hosts.changed", GatewayHosts),
      restart: (params: Params<typeof GatewayHostsRestartParams>) =>
        callVoid("gateway.hosts.restart", params),
      setIcon: (params: Params<typeof GatewayHostsSetIconParams>) =>
        callVoid("gateway.hosts.setIcon", params),
    },
    shutdown: callVoid("gateway.shutdown"),
  };
});

export type GatewayClient = Effect.Success<typeof makeGatewayClient>;
