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

const loaded = (sessions: ReturnType<typeof session>[]) =>
  AsyncResult.success<DaemonStateData>({
    sessions: new Map(sessions.map((s) => [s.id, s])),
    agents: new Map(),
    kinds: new Map([["claude", { kind: "claude", available: true, error: null }]]),
  });

it("has nothing until the state loads", () => {
  expect(daemonView(AsyncResult.initial())).toEqual({ planes: [], kinds: [], agents: [] });
});

it("groups sessions by plane, in creation order, and the rest by root", () => {
  const view = daemonView(
    loaded([
      session("s3", 3, { plane: "feat", root: "/planes/feat", name: "tests" }),
      session("s1", 1, { plane: "feat", root: "/planes/feat", agent: { kind: "claude" } }),
      session("s2", 2, { foreground: "vim" }),
    ]),
  );

  expect(view.planes).toEqual([
    {
      id: "feat",
      root: "/planes/feat",
      plane: "feat",
      tabs: [
        { id: "s1", label: "shell", kind: "claude" },
        { id: "s3", label: "tests", kind: null },
      ],
    },
    { id: "/work", root: "/work", plane: null, tabs: [{ id: "s2", label: "vim", kind: null }] },
  ]);
  expect(view.kinds).toEqual([{ kind: "claude", available: true, error: null }]);
});
