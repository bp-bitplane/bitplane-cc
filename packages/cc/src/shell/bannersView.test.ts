import type { GatewayHost } from "@bitplane/protocol/schema";
import type { DaemonStateData } from "../state/DaemonState";
import {
  adjutantSession,
  agent,
  createJob,
  daemonData,
  host,
  listed,
  row,
  session,
} from "../test/daemonData";
import { bannersView } from "./bannersView";

const feat = { hostId: "local", planeId: "feat" };

const banners = ({
  hosts = [host("local")],
  data = daemonData(),
  selected = null,
  activeTab = {},
  error,
  notice,
}: {
  hosts?: GatewayHost[];
  data?: DaemonStateData;
  selected?: typeof feat | null;
  activeTab?: Record<string, Record<string, string>>;
  error?: string;
  notice?: string;
}) =>
  bannersView({
    gateway: { hosts, error, hello: undefined },
    daemons: new Map(hosts.map((h) => [h.id, data])),
    ui: { selected, activeTab },
    notice,
  });

it("has none while all is well", () => {
  expect(banners({})).toEqual([]);
});

it("says the gateway connection dropped", () => {
  expect(banners({ error: "the connection closed" })).toEqual([
    { kind: "gatewayUnreachable", message: "the connection closed" },
  ]);
});

it("says the daemon is restarting", () => {
  expect(banners({ hosts: [host("local", { state: "restarting" })] })).toEqual([
    { kind: "daemonRestarting", hostId: "local" },
  ]);
});

it("lets cc retry a failed restart only on a gateway-run daemon", () => {
  const failed = host("local", { state: "error", phase: "shutdown", message: "exited with 1" });
  expect(banners({ hosts: [{ ...failed, run: "user" }] })).toEqual([
    { kind: "daemonRestartFailed", hostId: "local", message: "exited with 1", restartable: false },
  ]);
});

it("tells a failed restart apart from an unreachable daemon", () => {
  const error = (phase: "shutdown" | "bridge") =>
    banners({ hosts: [host("local", { state: "error", phase, message: "exited with 1" })] });
  expect(error("shutdown")).toEqual([
    { kind: "daemonRestartFailed", hostId: "local", message: "exited with 1", restartable: true },
  ]);
  expect(error("bridge")).toEqual([
    { kind: "daemonUnreachable", hostId: "local", message: "exited with 1" },
  ]);
});

it("names each unavailable module, restartable only on a gateway-run daemon", () => {
  const data = daemonData({
    capabilities: [
      { module: "session", available: true },
      { module: "plane", available: false, reason: "bp not found on PATH" },
    ],
  });
  const unavailable = {
    kind: "moduleUnavailable",
    hostId: "local",
    module: "plane",
    reason: "bp not found on PATH",
  };
  expect(banners({ data })).toEqual([{ ...unavailable, restartable: true }]);
  expect(banners({ data, hosts: [host("local", undefined, { run: "user" })] })).toEqual([
    { ...unavailable, restartable: false },
  ]);
});

it("follows the selected plane's host", () => {
  const hosts = [host("local"), host("box", { state: "restarting" })];
  expect(banners({ hosts })).toEqual([]);
  expect(banners({ hosts, selected: { hostId: "box", planeId: "feat" } })).toEqual([
    { kind: "daemonRestarting", hostId: "box" },
  ]);
});

it("says the selected plane's root is gone", () => {
  const data = daemonData({ planes: listed([row("feat", "gone")]) });
  expect(banners({ data, selected: feat })).toEqual([{ kind: "planeRootMissing", ...feat }]);
});

it("says the selected plane's post-create script failed", () => {
  const data = daemonData({
    planes: listed([row("feat")]),
    jobs: [createJob("j1", "feat", { status: { state: "scriptFailed" } })],
  });
  expect(banners({ data, selected: feat })).toEqual([
    { kind: "postCreateFailed", job: "j1", ...feat },
  ]);
  expect(banners({ data })).toEqual([]);
});

it("warns about the active tab's agent", () => {
  const data = daemonData({
    planes: listed([row("feat")]),
    sessions: [session("s1", 1, "feat"), session("s2", 2, "feat")],
    agents: [
      agent("s2", {
        tracking: "poll",
        lastError: { error: "rate_limit", message: "Usage limit reached" },
      }),
    ],
  });
  expect(banners({ data, selected: feat })).toEqual([]);
  expect(banners({ data, selected: feat, activeTab: { local: { feat: "s2" } } })).toEqual([
    { kind: "hooksBlocked" },
    { kind: "agentTurnFailed", error: "rate_limit", message: "Usage limit reached" },
  ]);
});

it("stacks the notice last", () => {
  const data = daemonData({
    capabilities: [{ module: "plane", available: false, reason: "no bp" }],
    planes: listed([row("feat")]),
    jobs: [createJob("j1", "feat", { status: { state: "scriptFailed" } })],
  });
  expect(
    banners({ data, selected: feat, notice: "Couldn't start the session" }).map((b) => b.kind),
  ).toEqual(["moduleUnavailable", "postCreateFailed", "notice"]);
});

it("doesn't show a terminal's agent troubles over an Adjutant tab", () => {
  const data = daemonData({
    planes: listed([row("feat")]),
    sessions: [session("s2", 2, "feat")],
    agents: [agent("s2", { tracking: "poll" })],
    adjutant: [adjutantSession("a1", 1, "feat")],
  });
  expect(banners({ data, selected: feat })).toEqual([]);
  expect(banners({ data, selected: feat, activeTab: { local: { feat: "a1" } } })).toEqual([]);
  expect(banners({ data, selected: feat, activeTab: { local: { feat: "s2" } } })).toEqual([
    { kind: "hooksBlocked" },
  ]);
});
