import type { DaemonFact } from "./daemon-card";
import type { PlaneKind } from "./plane-badges";
import type { PlaneTab } from "./plane-row";

export const PLANE_TABS: PlaneTab[] = [
  { id: "s1", label: "zsh", suffix: "pnpm dev", kind: null },
  { id: "s2", label: "Refactor theme", kind: "claude", agentState: "busy" },
  { id: "s3", label: "Review MR", kind: "claude", agentState: "waiting" },
  { id: "s4", label: "codex", kind: "codex", agentState: "exited" },
];

export const PLANES: { id: string; kind: PlaneKind; findings?: string[]; tabs: PlaneTab[] }[] = [
  { id: "bitplane-cc-refactor", kind: "ready", tabs: PLANE_TABS },
  {
    id: "bitplane-git-graph",
    kind: "ready",
    findings: ["dirty worktree"],
    tabs: PLANE_TABS.slice(0, 2),
  },
  { id: "fix-login", kind: "draft", tabs: [] },
  { id: "old-spike", kind: "gone", tabs: PLANE_TABS.slice(0, 1) },
  { id: "new-plane", kind: "creating", tabs: [] },
];

export const DAEMON_FACTS: DaemonFact[] = [
  { label: "Sessions", value: "6 running, 2 busy" },
  { label: "Settings", value: "Saved; restart to apply", tone: "pending" },
  { label: "File", value: "~/.config/bitplane/sessiond.toml", mono: true },
];
