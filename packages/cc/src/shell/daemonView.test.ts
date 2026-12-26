import type { Agent, PlanesModel } from "@bitplane/protocol/schema";
import { AsyncResult } from "effect/reactivity";
import type { DaemonStateData } from "../state/DaemonState";
import {
  adjutantSession,
  agent,
  session as ccSession,
  daemonData,
  listed,
  row as planeRow,
} from "../test/daemonData";
import { daemonView, type TabView } from "./daemonView";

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

const tab = (fields: Partial<TabView> & Pick<TabView, "id" | "label" | "kind" | "seq">) => ({
  name: null,
  program: "shell",
  lastActiveAt: 0,
  ...fields,
});

const loaded = (
  sessions: ReturnType<typeof session>[],
  model?: PlanesModel,
  agents: Agent[] = [],
) =>
  AsyncResult.success<DaemonStateData>({
    hello: undefined,
    sessions: new Map(sessions.map((s) => [s.id, s])),
    agents: new Map(agents.map((a) => [a.agentSession, a])),
    kinds: new Map([["claude", { kind: "claude", available: true, error: null }]]),
    jobs: new Map(),
    planes: model && { kind: "listed", model },
    jobLog: undefined,
    adjutant: new Map(),
  });

it("has nothing until the state loads", () => {
  expect(daemonView(AsyncResult.initial())).toEqual({
    planes: [],
    kinds: [],
    agents: [],
    adjutant: { on: false },
  });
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
      members: [],
      tabs: [
        tab({ id: "s1", label: "shell", kind: "claude", seq: 1 }),
        tab({ id: "s3", label: "tests", name: "tests", kind: null, seq: 3 }),
      ],
    },
    {
      id: "/work",
      root: "/work",
      plane: null,
      kind: "ready",
      findings: [],
      members: [],
      tabs: [tab({ id: "s2", label: "vim", program: "vim", kind: null, seq: 2 })],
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

it("shows the program's title beside a named tab's name", () => {
  const [tab] =
    daemonView(loaded([session("s1", 1, { name: "build", title: "make" })])).planes[0]?.tabs ?? [];

  expect(tab).toMatchObject({ label: "build", name: "build", program: "make", suffix: "make" });
});

it("badges an agent tab with its live agent's state, else its last one's", () => {
  const view = daemonView(
    loaded(
      [
        session("s1", 1, { agent: { kind: "claude" } }),
        session("s2", 2, { agent: { kind: "claude" } }),
      ],
      undefined,
      [
        agent("s1", { agentSession: "old", state: { kind: "exited" } }),
        agent("s1", { agentSession: "new", state: { kind: "waiting", reason: "permission" } }),
        agent("s2", { state: { kind: "unknown" } }),
      ],
    ),
  );

  const [s1, s2] = view.planes[0]?.tabs ?? [];
  expect(s1).toMatchObject({ agentState: "waiting", agentLabel: "waiting for permission" });
  expect(s2?.agentState).toBeUndefined();
});

it("gives each plane its members' worktrees", () => {
  const view = daemonView(
    loaded([], {
      planes: [
        {
          ...row("feat", "plane"),
          members: [
            { member: "@api", path: "/planes/feat/repos/api" },
            { member: "../web", path: "/planes/feat/web" },
          ],
        },
      ],
      planesDir: "/planes",
      planesDirExists: true,
      listError: null,
      refreshedAt: 1,
    }),
  );

  expect(view.planes[0]?.members).toEqual(["/planes/feat/repos/api", "/planes/feat/web"]);
});

it("puts Adjutant sessions among the terminals, in the order they were opened", () => {
  const data = daemonData({
    planes: listed([planeRow("feat")]),
    sessions: [ccSession("s1", 1, "feat"), ccSession("s3", 3, "feat")],
    adjutant: [
      adjutantSession("a2", 2, "feat", { name: "Fix it", state: "waiting", lastActiveAt: 5 }),
      adjutantSession("a4", 4, "feat"),
    ],
  });
  const [plane] = daemonView(AsyncResult.success(data)).planes;
  expect(plane?.tabs.map((t) => t.id)).toEqual(["s1", "a2", "s3", "a4"]);
  expect(plane?.tabs[1]).toMatchObject({
    label: "Fix it",
    adjutant: true,
    agentState: "waiting",
    lastActiveAt: 5,
  });
  expect(plane?.tabs[3]?.label).toBe("New conversation");
});

it.each([
  ["no module", [], { on: false }],
  ["contract 1", [{ module: "adjutant", available: true, info: { contract: 1 } }], { on: true }],
  [
    "a contract cc doesn't know",
    [{ module: "adjutant", available: true, info: { contract: 2 } }],
    { on: false, reason: expect.stringContaining("don't match") },
  ],
  [
    "a module that failed",
    [{ module: "adjutant", available: false, reason: "no disk" }],
    { on: false, reason: "no disk" },
  ],
])("knows from %s whether it can use adjutant", (_, capabilities, support) => {
  const data = daemonData({ capabilities });
  expect(daemonView(AsyncResult.success(data)).adjutant).toEqual(support);
});
