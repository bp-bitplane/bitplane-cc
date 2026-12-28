import type { Agent } from "@bitplane/protocol/schema";
import type { DaemonView, PlaneView } from "./daemonView";
import { launcherItems } from "./launcherView";

const plane: PlaneView = {
  id: "feat",
  root: "/planes/feat",
  plane: "feat",
  kind: "ready",
  findings: [],
  members: [],
  tabs: [],
};

const agent = (agentSession: string, extra: Partial<Agent> = {}): Agent => ({
  agentSession,
  cwd: "/planes/feat/sub",
  kind: "claude",
  lastError: null,
  name: null,
  session: null,
  state: { kind: "exited" },
  tracking: "hooks",
  ...extra,
});

it("offers a terminal, each agent kind and the plane's agents to resume", () => {
  const daemon: DaemonView = {
    planes: [plane],
    kinds: [
      { kind: "claude", available: true, error: null },
      { kind: "codex", available: false, error: "not installed" },
    ],
    agents: [
      agent("a1", { name: "refactor" }),
      agent("a2", { session: "s1" }),
      agent("a3", { state: { kind: "idle" } }),
      agent("a4", { cwd: "/planes/feature" }),
    ],
  };

  expect(launcherItems(daemon, plane)).toEqual([
    { id: "terminal", label: "Terminal", kind: null, disabled: false, agent: null },
    {
      id: "kind:claude",
      label: "Claude",
      kind: "claude",
      disabled: false,
      reason: undefined,
      agent: { kind: "claude", resume: null, cwd: null },
    },
    {
      id: "kind:codex",
      label: "codex",
      kind: "codex",
      disabled: true,
      reason: "not installed",
      agent: { kind: "codex", resume: null, cwd: null },
    },
    {
      id: "resume:a1",
      label: "Resume refactor",
      kind: "claude",
      disabled: false,
      agent: { kind: "claude", resume: "a1", cwd: "/planes/feat/sub" },
    },
  ]);
});
