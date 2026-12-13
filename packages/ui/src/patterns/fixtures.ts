import type { DaemonFact } from "./daemon-card";
import type { PlaneKind } from "./plane-badges";
import type { PlaneTab } from "./plane-row";
import type { ChangeGroup } from "./source-control";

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

export const CHANGE_GROUPS: ChangeGroup[] = [
  {
    title: "Staged",
    changes: [
      { path: "packages/ui/src/theme.css", kind: "modified" },
      { path: "packages/ui/package.json", kind: "added" },
    ],
  },
  {
    title: "Changes",
    changes: [
      { path: "src/sidebar/Sidebar.tsx", kind: "modified", current: true },
      { path: "src/ui/Centered.module.css", kind: "deleted" },
      { path: "src/tabs/SessionTab.tsx", kind: "renamed" },
    ],
  },
  { title: "Untracked", changes: [{ path: "packages/ui/mockups/", kind: "untracked" }] },
];

export const CREATE_PHASES = ["Resolve", "Fetch", "Worktrees", "Post-create"];

export const CREATE_LOG = `$ bp create --here @bp/bitplane-cc:alfonz/bitplane-cc-refactor
Resolving @bp/bitplane-cc… ok
Fetching git@github.com:bp-bitplane/bitplane-cc.git
remote: Enumerating objects: 4182, done.
Receiving objects: 100% (4182/4182), 2.31 MiB | 8.4 MiB/s
Creating worktree bp-bitplane/bitplane-cc on alfonz/bitplane-cc-refactor (new branch)`;

export const POST_CREATE_LOG = `$ pnpm install
Lockfile is up to date, resolution step is skipped
ERR_PNPM_FETCH_404  GET https://registry.npmjs.org/@bitplane%2Fui: Not Found - 404
exit 1`;

export const BITPLANE_CC_REPO = {
  name: "bitplane-cc",
  branch: "alfonz/bitplane-cc-refactor",
  ahead: 2,
  groups: CHANGE_GROUPS,
};
