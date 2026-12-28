import type { GatewayHost } from "@bitplane/protocol/schema";
import { hostColour } from "@bitplane/ui/patterns";
import type { DaemonStateData } from "../../backend/state/DaemonState";
import { daemonData, host } from "../../test/daemonData";
import type { DaemonView, PlaneView, TabView } from "./daemonView";
import {
  envWarning,
  hostFailure,
  hostsView,
  planeAfter,
  recentView,
  sessionOverlay,
  shownPlanes,
} from "./sidebarView";

const hosts = ({
  list = [host("local"), host("build")],
  error,
  filter = null,
  data = new Map(list.map((h) => [h.id, daemonData()])),
}: {
  list?: GatewayHost[];
  error?: string;
  filter?: string | null;
  data?: ReadonlyMap<string, DaemonStateData | undefined>;
}) => hostsView({ gateway: { hosts: list, error, hello: undefined }, daemons: data, filter });

it("lists every host with its colour, and shows the filter's", () => {
  const view = hosts({ filter: "build" });

  expect(view.gateway).toEqual({ status: "connected", error: undefined });
  expect(view.hosts.map((h) => [h.id, h.colour, h.state, h.stale])).toEqual([
    ["local", hostColour(0), "ready", false],
    ["build", hostColour(1), "ready", false],
  ]);
  expect(view.shown.map((h) => h.id)).toEqual(["build"]);
  expect(hosts({}).shown).toHaveLength(2);
});

it("is connecting until the hosts load", () => {
  const view = hostsView({ gateway: undefined, daemons: new Map(), filter: null });
  expect(view).toMatchObject({ gateway: { status: "connecting" }, hosts: [] });
});

it("restarts a failing host's daemon only when the gateway runs it", () => {
  const error = { state: "error", phase: "ssh", message: "refused" } as const;
  const view = hosts({
    list: [host("gpu-1", error), host("lab", error, { run: "user" })],
  });

  expect(view.hosts.map((h) => [h.id, h.state, h.error, h.retry, h.stale])).toEqual([
    ["gpu-1", "error", { phase: "ssh", message: "refused" }, true, true],
    ["lab", "error", { phase: "ssh", message: "refused" }, false, true],
  ]);
});

it("is connecting while cc's own connection to a ready host is down", () => {
  const view = hosts({
    list: [host("local"), host("build", { state: "restarting" })],
    data: new Map([["local", { ...daemonData(), hello: undefined }]]),
  });

  expect(view.hosts.map((h) => [h.id, h.state, h.stale])).toEqual([
    ["local", "connecting", true],
    ["build", "restarting", true],
  ]);
});

it("marks every host unreachable while the gateway is", () => {
  const view = hosts({ error: "the connection closed" });
  const error = { phase: "gateway", message: "the connection closed" };

  expect(view.gateway).toEqual({ status: "failed", error });
  expect(view.hosts.map((h) => [h.state, h.error, h.retry, h.stale])).toEqual([
    ["unreachable", error, false, true],
    ["unreachable", error, false, true],
  ]);
});

describe("hostFailure", () => {
  const failing = hosts({
    list: [host("local"), host("gpu-1", { state: "error", phase: "ssh", message: "refused" })],
  });

  it("marks a failure no host header shows", () => {
    expect(hostFailure(failing, false)).toEqual({
      label: "gpu-1",
      error: { phase: "ssh", message: "refused" },
      restart: "gpu-1",
    });
    expect(hostFailure(failing, true)).toBeUndefined();
  });

  it("marks only the filtered host's", () => {
    expect(hostFailure({ ...failing, shown: failing.hosts.slice(0, 1) }, false)).toBeUndefined();
  });

  it("marks a gateway that lists no hosts", () => {
    const view = hostsView({
      gateway: { hosts: [], error: "refused", hello: undefined },
      daemons: new Map(),
      filter: null,
    });
    expect(hostFailure(view, true)).toEqual({
      label: "gateway",
      error: { phase: "gateway", message: "refused" },
    });
  });
});

describe("recentView", () => {
  const now = new Date(2026, 11, 25, 15).getTime();
  const daemons = new Map([
    [
      "local",
      daemon(
        plane("feat", [tab("s1", 1, now - 120_000), tab("s2", 2, 0)]),
        plane("fix", [tab("s3", 3, now - 5 * 3_600_000), tab("s4", 4, 0)]),
      ),
    ],
    ["build", daemon(plane("train", [tab("s5", 5, now - 30_000)]))],
  ]);
  const rows = (hosts: string[]) =>
    recentView({ hosts, daemons, now }).map((g) => [
      g.label,
      g.sessions.map((s) => `${s.hostId}/${s.planeId}/${s.tab.id} ${s.time}`),
    ]);

  it("ranks every host's sessions by their last reply, under when it was", () => {
    expect(rows(["local", "build"])).toEqual([
      ["This hour", ["build/train/s5 now", "local/feat/s1 2m"]],
      ["Today", ["local/fix/s3 5h"]],
      ["No reply yet", ["local/fix/s4 ", "local/feat/s2 "]],
    ]);
  });

  it("shows only the hosts given", () => {
    expect(rows(["build"])).toEqual([["This hour", ["build/train/s5 now"]]]);
  });
});

it("covers the sessions of a host out of reach", () => {
  const view = hosts({
    list: [
      host("local"),
      host("build", { state: "connecting" }),
      host("x", { state: "restarting" }),
    ],
  });
  expect(view.hosts.map(sessionOverlay)).toEqual([
    undefined,
    "Reconnecting to build…",
    "Restarting daemon…",
  ]);
  expect(sessionOverlay(undefined)).toBeUndefined();
});

describe("stepping through the planes", () => {
  const view = hosts({ filter: null });
  const daemons = new Map([
    ["local", daemon(plane("feat", []), plane("fix", []))],
    ["build", daemon(plane("train", []))],
  ]);
  const planes = shownPlanes(view, daemons);
  const at = (planeId: string) => planes.find((p) => p.planeId === planeId) ?? null;

  it("follows the Sidebar's order across the shown hosts", () => {
    expect(planes.map((p) => `${p.hostId}/${p.planeId}`)).toEqual([
      "local/feat",
      "local/fix",
      "build/train",
    ]);
    expect(shownPlanes(hosts({ filter: "build" }), daemons)).toEqual([
      { hostId: "build", planeId: "train" },
    ]);
  });

  it("wraps around, and starts at an end when none is selected", () => {
    expect(planeAfter(planes, at("fix"), 1)).toEqual(at("train"));
    expect(planeAfter(planes, at("train"), 1)).toEqual(at("feat"));
    expect(planeAfter(planes, at("feat"), -1)).toEqual(at("train"));
    expect(planeAfter(planes, null, 1)).toEqual(at("feat"));
    expect(planeAfter(planes, null, -1)).toEqual(at("train"));
    expect(planeAfter([], null, 1)).toBeUndefined();
  });
});

const tab = (id: string, seq: number, lastActiveAt: number): TabView => ({
  id,
  label: id,
  name: null,
  program: id,
  kind: null,
  seq,
  lastActiveAt,
});

const plane = (id: string, tabs: TabView[]): PlaneView => ({
  id,
  root: `/planes/${id}`,
  plane: id,
  kind: "ready",
  findings: [],
  members: [],
  tabs,
});

const daemon = (...planes: PlaneView[]): DaemonView => ({ planes, kinds: [], agents: [] });

describe("the env warning", () => {
  const capturing = (captureError: string | null) => {
    const data = daemonData();
    return {
      ...data,
      hello: data.hello && { ...data.hello, settings: { warnings: 0, error: null, captureError } },
    };
  };
  const warning = (data: Record<string, DaemonStateData | undefined>) =>
    envWarning(
      hosts({ list: Object.keys(data).map((id) => host(id)), data: new Map(Object.entries(data)) }),
      new Map(Object.entries(data)),
    );

  it("is absent while every host's capture works", () => {
    expect(warning({ mac: capturing(null), box: capturing(null) })).toBeUndefined();
  });

  it("names the one host whose capture failed, and why", () => {
    expect(warning({ mac: capturing("timed out after 5s"), box: capturing(null) })).toBe(
      "Login-shell environment failed on mac: timed out after 5s; its sessions use the daemon's own environment.",
    );
  });

  it("counts several hosts, by name", () => {
    expect(warning({ mac: capturing("timed out"), box: capturing("no shell") })).toBe(
      "Login-shell environment failed on 2 hosts (mac, box); their sessions use the daemon's own environment.",
    );
  });

  it("skips a host cc isn't connected to", () => {
    expect(
      warning({ mac: { ...capturing("timed out"), hello: undefined }, box: capturing(null) }),
    ).toBeUndefined();
  });
});
