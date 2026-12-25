import type { PlanesModel } from "@bitplane/protocol/schema";
import { AsyncResult } from "effect/reactivity";
import type { DaemonStateData } from "../state/DaemonState";
import { daemonView } from "./daemonView";

const session = (id: string, seq: number, extra: object = {}) => ({
  id,
  seq,
  root: "/work",
  attachments: 0,
  size: { cols: 80, rows: 24 },
  status: { state: "running" as const },
  agent: null,
  foreground: null,
  lastActiveAt: 0,
  name: null,
  plane: null,
  rootGone: false,
  title: null,
  ...extra,
});

const loaded = (sessions: ReturnType<typeof session>[], model?: PlanesModel) =>
  AsyncResult.success<DaemonStateData>({
    hello: undefined,
    sessions: new Map(sessions.map((s) => [s.id, s])),
    agents: new Map(),
    kinds: new Map([["claude", { kind: "claude", available: true, error: null }]]),
    jobs: new Map(),
    planes: model && { kind: "listed", model },
    jobLog: undefined,
  });

it("has nothing until the state loads", () => {
  expect(daemonView(AsyncResult.initial())).toEqual({ planes: [], kinds: [], agents: [] });
});

it("groups sessions by root, in creation order, until the planes load", () => {
  const view = daemonView(
    loaded([
      session("s3", 3, { plane: "feat", root: "/planes/feat", name: "tests" }),
      session("s1", 1, { plane: "feat", root: "/planes/feat", agent: { kind: "claude" } }),
      session("s2", 2, { foreground: "vim" }),
    ]),
  );

  expect(view.planes).toEqual([
    {
      id: "/planes/feat",
      root: "/planes/feat",
      plane: null,
      kind: "ready",
      findings: [],
      tabs: [
        { id: "s1", label: "shell", kind: "claude", seq: 1, lastActiveAt: 0 },
        { id: "s3", label: "tests", kind: null, seq: 3, lastActiveAt: 0 },
      ],
    },
    {
      id: "/work",
      root: "/work",
      plane: null,
      kind: "ready",
      findings: [],
      tabs: [{ id: "s2", label: "vim", kind: null, seq: 2, lastActiveAt: 0 }],
    },
  ]);
  expect(view.kinds).toEqual([{ kind: "claude", available: true, error: null }]);
});

const row = (id: string, kind: string, findings: string[] = []) => ({
  id,
  kind: kind as "plane",
  root: `/planes/${id}`,
  findings,
  members: [],
});

it("lists the planes by id, each with its sessions, the rest under their root", () => {
  const view = daemonView(
    loaded(
      [
        session("s1", 1, { plane: "beta", root: "/planes/beta" }),
        session("s2", 2, { plane: "gone-busy", root: "/planes/gone-busy" }),
        session("s3", 3, { plane: "elsewhere", root: "/tmp" }),
      ],
      {
        planes: [
          row("beta", "plane", ["dirty"]),
          row("alpha", "draft"),
          row("gone-busy", "gone"),
          row("gone-idle", "gone"),
          row("future", "unknown"),
        ],
        planesDir: "/planes",
        planesDirExists: true,
        listError: null,
        refreshedAt: 1,
      },
    ),
  );

  expect(view.planes.map((p) => [p.id, p.kind, p.findings, p.tabs.map((t) => t.id)])).toEqual([
    ["alpha", "draft", [], []],
    ["beta", "ready", ["dirty"], ["s1"]],
    ["gone-busy", "gone", [], ["s2"]],
    ["/tmp", "ready", [], ["s3"]],
  ]);
  expect(view.planes[1]).toMatchObject({ root: "/planes/beta", plane: "beta" });
});
