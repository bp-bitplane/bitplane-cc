import { type FilterGateway, hostColour, type PlaneTab } from "@bitplane/ui/patterns";
import type { Line, Plane } from "@bitplane/ui/screens";

const CHECKOUT_TABS: PlaneTab[] = [
  { id: "redesign", label: "Checkout", kind: "claude", agentState: "busy" },
  { id: "tests", label: "Cart tests", kind: "claude", agentState: "waiting" },
  { id: "dev", label: "zsh", kind: null },
];

const AUTH_TABS: PlaneTab[] = [
  { id: "auth", label: "Rotate tokens", kind: "claude", agentState: "idle" },
];

export const LOCAL_PLANES: Plane[] = [
  { id: "checkout-redesign", kind: "ready", host: "mac", tabs: CHECKOUT_TABS },
  { id: "auth-rework", kind: "ready", host: "mac", tabs: AUTH_TABS },
  { id: "upgrade-node", kind: "ready", host: "mac", tabs: [] },
];

export const REMOTE_PLANES: Plane[] = [
  {
    id: "search-index",
    kind: "ready",
    host: "devbox",
    tabs: [{ id: "search", label: "Speed up reindex", kind: "claude", agentState: "busy" }],
  },
  {
    id: "train-embeddings",
    kind: "ready",
    host: "gpu-1",
    tabs: [{ id: "train", label: "zsh", suffix: "train.py", kind: null }],
  },
];

export const PLANES = [...LOCAL_PLANES, ...REMOTE_PLANES];

// The id "mac" is the one AppShell treats as this machine.
export const GATEWAYS: FilterGateway[] = [
  {
    name: "This Mac",
    url: "http://127.0.0.1:7420",
    status: "connected",
    hosts: [
      { id: "mac", label: "This Mac", colour: hostColour(0), icon: "laptop", state: "ready" },
      { id: "devbox", label: "devbox", colour: hostColour(1), icon: "server", state: "ready" },
      { id: "gpu-1", label: "gpu-1", colour: hostColour(2), icon: "cpu", state: "ready" },
    ],
  },
];

export const CHECKOUT_REPOS = [
  {
    name: "api",
    branch: "checkout-redesign",
    ahead: 2,
    groups: [
      {
        title: "Changes" as const,
        changes: [
          { path: "src/routes/checkout.ts", kind: "modified" as const },
          { path: "src/payments/intent.ts", kind: "added" as const },
        ],
      },
    ],
  },
  {
    name: "web",
    branch: "checkout-redesign",
    ahead: 1,
    groups: [
      {
        title: "Staged" as const,
        changes: [{ path: "src/checkout/Summary.tsx", kind: "added" as const }],
      },
      {
        title: "Changes" as const,
        changes: [
          { path: "src/checkout/Page.tsx", kind: "modified" as const },
          { path: "src/checkout/OldForm.tsx", kind: "deleted" as const },
        ],
      },
    ],
  },
  {
    name: "docs",
    branch: "checkout-redesign",
    groups: [
      {
        title: "Changes" as const,
        changes: [{ path: "guides/payments.md", kind: "modified" as const }],
      },
    ],
  },
];

export const REDESIGN: Line[] = [
  [["> ", 8], ["Move checkout to the new payments API"]],
  [[" "]],
  [["⏺ ", 2], ["I'll start in api, then update web and docs."]],
  [[" "]],
  [["⏺ ", 2], ["Update(api/src/routes/checkout.ts)"]],
  [
    ["  ⎿  Updated with ", 8],
    ["31 additions", 2],
    [" and ", 8],
    ["12 removals", 1],
  ],
  [[" "]],
  [["⏺ ", 2], ["Write(web/src/checkout/Summary.tsx)"]],
  [["  ⎿  Wrote 64 lines", 8]],
  [[" "]],
  [["⏺ ", 2], ["Update(docs/guides/payments.md)"]],
  [
    ["  ⎿  Updated with ", 8],
    ["9 additions", 2],
    [" and ", 8],
    ["4 removals", 1],
  ],
  [[" "]],
  [
    ["✶ Running the checkout tests… ", 3],
    ["(esc to interrupt)", 8],
  ],
];

export const WAITING: Line[] = [
  [["> ", 8], ["Find out why the cart tests are flaky"]],
  [[" "]],
  [["⏺ ", 2], ["Two tests share a clock. I'll run them alone."]],
  [[" "]],
  [["Bash command", 3]],
  [["  pnpm test cart --repeat 20"]],
  [[" "]],
  [["Do you want to proceed?"]],
  [["❯ 1. Yes", 6]],
  [["  2. No, and tell Claude what to do differently", 8]],
];

export const TRAINING: Line[] = [
  [
    ["~/planes/train-embeddings", 6],
    [" on ", 8],
    ["gpu-1", 3],
  ],
  [["❯ ", 2], ["python train.py --epochs 20"]],
  [[" "]],
  [["epoch  1/20  ", 8], ["loss 2.314"]],
  [["epoch  2/20  ", 8], ["loss 1.872"]],
  [["epoch  3/20  ", 8], ["loss 1.590"]],
];
