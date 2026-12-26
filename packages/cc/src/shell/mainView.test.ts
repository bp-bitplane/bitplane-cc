import type { DaemonStateData } from "../state/DaemonState";
import { adjutantSession, createJob, daemonData, listed, row, session } from "../test/daemonData";
import { type MainView, mainView } from "./mainView";

const connected = { kind: "connected", hosts: [] } as const;
const feat = { hostId: "local", planeId: "feat" };

const view = (data: DaemonStateData | undefined, selected: typeof feat | null = null) =>
  mainView({ gateway: connected, daemons: new Map([["local", data]]), selected });

const screen = (v: MainView) => v.screen;

it("waits for the gateway, or says why it can't be reached", () => {
  const daemons = new Map();
  expect(mainView({ gateway: { kind: "connecting" }, daemons, selected: null })).toEqual({
    screen: "connecting",
  });
  expect(
    mainView({ gateway: { kind: "failed", message: "refused" }, daemons, selected: feat }),
  ).toEqual({ screen: "gatewayFailed", message: "refused" });
});

it("blocks on bp being unavailable", () => {
  const data = daemonData({ planes: { kind: "unavailable", reason: "bp not found on PATH" } });
  expect(view(data, feat)).toEqual({ screen: "bpUnavailable", reason: "bp not found on PATH" });
});

it("tells git missing apart from another list failure", () => {
  const failed = (envelope: unknown) =>
    daemonData({
      planes: listed([row("feat")], { listError: { message: "bp list exited with 2", envelope } }),
    });
  const gitMissing = {
    error: "git_missing",
    code: 2,
    message: "git version 2.30.1 found at /usr/bin/git.",
    problems: [],
    remedy: null,
  };
  expect(view(failed(gitMissing))).toEqual({
    screen: "gitMissing",
    hostId: "local",
    message: "git version 2.30.1 found at /usr/bin/git.",
  });
  expect(view(failed(null))).toEqual({
    screen: "listFailed",
    hostId: "local",
    message: "bp list exited with 2",
  });
});

it("shows the planes when any host lists them", () => {
  const unavailable = daemonData({ planes: { kind: "unavailable", reason: "no bp" } });
  const daemons = new Map([
    ["box", unavailable],
    ["local", daemonData({ planes: listed([row("feat")]) })],
  ]);
  expect(mainView({ gateway: connected, daemons, selected: null }).screen).toBe("selectPlane");
});

it("invites creating the first plane, or says the planes directory is missing", () => {
  expect(view(daemonData())).toEqual({ screen: "noPlanes", planesDir: "/planes" });
  expect(view(daemonData({ planes: listed([], { planesDirExists: false }) }))).toEqual({
    screen: "planesDirMissing",
    planesDir: "/planes",
  });
});

it("offers to create a plane while sessions run outside every plane", () => {
  const data = daemonData({ sessions: [session("s1", 1, null)] });
  expect(view(data)).toEqual({ screen: "noPlanes", planesDir: "/planes" });
});

it("hints at the sidebar while nothing is selected", () => {
  expect(screen(view(daemonData({ planes: listed([row("feat")]) })))).toBe("selectPlane");
  expect(screen(view(undefined))).toBe("selectPlane");
});

it("waits for the selected plane's host to load", () => {
  expect(view(undefined, feat)).toEqual({ screen: "loading", ...feat });
});

it("leaves the selected plane's sessions to the tabs", () => {
  const data = daemonData({ planes: listed([row("feat")]), sessions: [session("s1", 1, "feat")] });
  expect(view(data, feat)).toEqual({ screen: "tabs", ...feat });
});

it("offers a new session in a plane without any", () => {
  expect(view(daemonData({ planes: listed([row("feat")]) }), feat)).toEqual({
    screen: "noSessions",
    ...feat,
  });
});

it("shows progress for a plane being created, over its row", () => {
  const data = daemonData({
    planes: listed([row("feat", "draft")]),
    jobs: [createJob("j1", "feat")],
    jobLog: { job: "j1", lines: ["Fetching", "Adding"], dropped: 3 },
  });
  expect(view(data, feat)).toMatchObject({
    screen: "creating",
    ...feat,
    phase: 1,
    log: "[3 earlier lines dropped]\nFetching\nAdding",
    startedBy: "cc 0.1.0",
  });
});

it("shows the latest create of a plane before its row arrives", () => {
  const data = daemonData({
    jobs: [
      createJob("j2", "feat", { status: { state: "succeeded" }, startedAt: 2 }),
      createJob("j1", "feat", { status: { state: "failed", reason: "died" } }),
      createJob("j3", "other", { startedAt: 3 }),
    ],
  });
  expect(view(data, feat)).toMatchObject({ screen: "creating", job: { id: "j2" }, log: undefined });
});

it("says a create failed, with bp's envelope", () => {
  const envelope = {
    error: "fetch_failed",
    code: 1,
    message: "Fetching @bp/bitplane-cc failed",
    problems: [{ subject: "@bp/bitplane-cc", message: "Permission denied (publickey)" }],
    remedy: "Check your SSH key, then try again.",
  };
  const data = daemonData({
    jobs: [
      createJob("j1", "feat", {
        status: { state: "nothingCreated" },
        detail: { plane: "feat", envelope },
      }),
    ],
  });
  const { code: _, ...shown } = envelope;
  expect(view(data, feat)).toMatchObject({ screen: "createFailed", envelope: shown });
});

it("says a gone plane without sessions is gone", () => {
  expect(screen(view(daemonData(), feat))).toBe("gone");
  expect(screen(view(daemonData({ planes: listed([row("feat", "gone")]) }), feat))).toBe("gone");
});

it("keeps a gone plane's sessions on screen", () => {
  const data = daemonData({
    planes: listed([row("feat", "gone")]),
    sessions: [session("s1", 1, "feat")],
  });
  expect(screen(view(data, feat))).toBe("tabs");
});

it("shows the tabs of a plane that has only an Adjutant session", () => {
  const data = daemonData({
    planes: listed([row("feat")]),
    adjutant: [adjutantSession("a1", 1, "feat")],
  });
  expect(screen(view(data, feat))).toBe("tabs");
});
