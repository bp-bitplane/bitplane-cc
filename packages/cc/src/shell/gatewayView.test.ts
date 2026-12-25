import { AsyncResult } from "effect/reactivity";
import { gatewayView } from "./gatewayView";

it("is connecting until the hosts arrive", () => {
  expect(gatewayView(AsyncResult.initial())).toEqual({ kind: "connecting" });
  expect(gatewayView(AsyncResult.success(undefined))).toEqual({ kind: "connecting" });
});

it("reports a failure", () => {
  const view = gatewayView(AsyncResult.fail(new Error("refused")));
  expect(view.kind).toBe("failed");
  expect(view.kind === "failed" && view.message).toContain("refused");
});

it("maps the gateway's hosts", () => {
  const hosts = [
    { id: "local", transport: "local", status: { state: "ready" } },
    { id: "box", transport: "system", icon: "cloud", status: { state: "connecting" } },
    {
      id: "lab",
      transport: "system",
      status: { state: "error", phase: "ssh", message: "timed out" },
    },
    { id: "new", status: { state: "sleeping" } },
  ];
  expect(gatewayView(AsyncResult.success({ hosts }))).toEqual({
    kind: "connected",
    hosts: [
      { id: "local", icon: "laptop", state: "ready", error: undefined },
      { id: "box", icon: "cloud", state: "connecting", error: undefined },
      { id: "lab", icon: "server", state: "error", error: { phase: "ssh", message: "timed out" } },
      { id: "new", icon: "server", state: "unknown", error: undefined },
    ],
  });
});
