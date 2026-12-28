import { GatewayHosts } from "@bitplane/protocol/schema";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { gatewayView } from "./gatewayView";

it("is connecting until the hosts arrive", () => {
  expect(gatewayView(AsyncResult.initial())).toEqual({ kind: "connecting" });
  expect(
    gatewayView(AsyncResult.success({ hosts: undefined, error: undefined, hello: undefined })),
  ).toEqual({
    kind: "connecting",
  });
});

it("says why the gateway can't be reached before the hosts first load", () => {
  expect(
    gatewayView(AsyncResult.success({ hosts: undefined, error: "refused", hello: undefined })),
  ).toEqual({
    kind: "failed",
    message: "refused",
  });
});

it("reports a failure", () => {
  const view = gatewayView(AsyncResult.fail(new Error("refused")));
  expect(view.kind).toBe("failed");
  expect(view.kind === "failed" && view.message).toContain("refused");
});

it("maps the gateway's hosts", () => {
  const hosts = Schema.decodeUnknownSync(GatewayHosts)({
    hosts: [
      { id: "local", run: "gateway", transport: "local", status: { state: "ready" } },
      {
        id: "box",
        run: "user",
        transport: "system",
        icon: "cloud",
        status: { state: "connecting" },
      },
      {
        id: "lab",
        run: "user",
        transport: "system",
        status: { state: "error", phase: "ssh", message: "timed out" },
      },
      { id: "new", run: "user", transport: "system", status: { state: "sleeping" } },
    ],
  });
  expect(
    gatewayView(AsyncResult.success({ hosts: hosts.hosts, error: undefined, hello: undefined })),
  ).toEqual({
    kind: "connected",
    hosts: [
      { id: "local", icon: "laptop", state: "ready", error: undefined },
      { id: "box", icon: "cloud", state: "connecting", error: undefined },
      { id: "lab", icon: "server", state: "error", error: { phase: "ssh", message: "timed out" } },
      { id: "new", icon: "server", state: "unknown", error: undefined },
    ],
  });
});
