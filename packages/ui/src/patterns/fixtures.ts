import type { DaemonFact } from "./daemon-card";
import { type FilterGateway, hostColour } from "./host";
import type { PlaneKind } from "./plane-badges";
import type { PlaneTab } from "./plane-row";
import type { ChangeGroup } from "./source-control";

export const PLANE_TABS: PlaneTab[] = [
  { id: "s1", label: "zsh", suffix: "pnpm dev", kind: null },
  { id: "s2", label: "Refactor theme", kind: "claude", agentState: "busy" },
  { id: "s3", label: "Review MR", kind: "claude", agentState: "waiting" },
  { id: "s4", label: "codex", kind: "codex", agentState: "exited" },
];

export interface FixturePlane {
  id: string;
  kind: PlaneKind;
  /** An id in HOSTS. */
  host: string;
  stale?: boolean;
  findings?: string[];
  tabs: PlaneTab[];
}

/** cc's own gateway with this Mac's daemon, and a build server's gateway with two hosts. */
export const GATEWAYS: FilterGateway[] = [
  {
    name: "This Mac",
    url: "http://127.0.0.1:7420",
    status: "connected",
    hosts: [
      {
        id: "mac",
        label: "This Mac",
        title: "This Mac · via This Mac",
        colour: hostColour(0),
        icon: "laptop",
        state: "ready",
        planes: 5,
      },
    ],
  },
  {
    name: "build",
    url: "http://build.lan:7420",
    status: "connected",
    hosts: [
      {
        id: "build",
        label: "build",
        title: "build · via build",
        colour: hostColour(1),
        icon: "server",
        state: "ready",
        planes: 1,
        behind: "0.10.0",
      },
      {
        id: "gpu-1",
        label: "gpu-1",
        title: "gpu-1 · via build",
        colour: hostColour(2),
        icon: "cpu",
        state: "ready",
        planes: 1,
      },
    ],
  },
];

export const UNREACHABLE_GATEWAY: FilterGateway = {
  name: "lab",
  url: "http://lab.example.com:7420",
  status: "failed",
  hosts: [],
};

export const HOSTS = GATEWAYS.flatMap((g) => g.hosts);

export const PLANES: FixturePlane[] = [
  { id: "bitplane-cc-refactor", kind: "ready", host: "mac", tabs: PLANE_TABS },
  {
    id: "bitplane-git-graph",
    kind: "ready",
    host: "mac",
    findings: ["dirty worktree"],
    tabs: PLANE_TABS.slice(0, 2),
  },
  { id: "fix-login", kind: "draft", host: "mac", tabs: [] },
  { id: "old-spike", kind: "gone", host: "mac", tabs: PLANE_TABS.slice(0, 1) },
  { id: "new-plane", kind: "creating", host: "mac", tabs: [] },
  { id: "train-embeddings", kind: "ready", host: "build", tabs: PLANE_TABS.slice(0, 1) },
  { id: "cuda-bench", kind: "ready", host: "gpu-1", tabs: [] },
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

/** What `bp project list` gives Create plane's picker on This Mac. */
export const PROJECTS: { spec: string; missing?: boolean }[] = [
  { spec: "@bp/bitplane-cc" },
  { spec: "@bp/bitplane-cli" },
  { spec: "@bp/bitplane-docs" },
  { spec: "@bp/bitplane-gateway" },
  { spec: "@bp/bitplane-protocol" },
  { spec: "@bp/bitplane-sessiond" },
  { spec: "@signageos/infra/staging-seed" },
  { spec: "@sos/cli" },
  { spec: "@sos/display/display-android", missing: true },
  { spec: "@sos/display/display-brightsign" },
  { spec: "@sos/infra/flux-sos" },
  { spec: "@sos/infra/terraform" },
  { spec: "@sos/lib/zod-utils" },
  { spec: "@sos/services/core" },
  { spec: "@sos/services/device-consumer" },
  { spec: "@sos/services/device-provisioning-authority" },
  { spec: "@sos/services/event-stream-distributor" },
  { spec: "@sos/services/mailer" },
];

/** The cc setting `branch-prefix`; Create plane fills the branch in as prefix + id. */
export const BRANCH_PREFIX = "alfonz/";

/** The clock the Recent fixtures are read at: a Tuesday afternoon. */
export const RECENT_NOW = new Date(2026, 11, 15, 14, 30).getTime();

/** Minutes since each tab of `PLANES` last replied, in list order; `null` never has. */
const RECENT_MINUTES = [0, 12, 130, 600, 1500, 4400, 12_000, null];

/** Every tab of `planes`, latest reply first, with when it last replied (`0` for never). */
export function recentTabs(
  planes: FixturePlane[],
): { plane: FixturePlane; tab: PlaneTab; at: number }[] {
  return planes
    .flatMap((plane) => plane.tabs.map((tab) => ({ plane, tab })))
    .map((entry, i) => {
      const minutes = RECENT_MINUTES[i] ?? null;
      return { ...entry, at: minutes === null ? 0 : RECENT_NOW - minutes * 60_000 };
    });
}

/** `now`, `3m`, `2h`, `4d`, as cc shows a last reply. */
export function ago(at: number): string {
  if (at <= 0) return "";
  const minutes = Math.floor((RECENT_NOW - at) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}
