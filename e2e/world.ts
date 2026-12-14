import type { PlaneRow } from "../src/ipc";
import {
  agent,
  ccSettings,
  connectedDaemon,
  gateway,
  hostSettings,
  hubSnapshot,
  planesModel,
  repo,
  session,
} from "../src/test/builders";
import type { Handlers } from "./fixtures";

const rows: PlaneRow[] = [
  {
    id: "alpha",
    name: "alpha",
    directory: "/planes/alpha",
    kind: "plane",
    findings: [],
    members: ["@api", "@web"],
  },
  {
    id: "beta",
    name: "beta",
    directory: "/planes/beta",
    kind: "plane",
    findings: ["dirty"],
    members: ["@api"],
  },
];

export const README =
  "# cc on @bitplane/ui\n\nA *Markdown* preview with:\n\n- a list\n- of items\n";
export const PLANE_TOML = '[plane]\nmembers = ["@api", "@web"]\n';

/**
 * cc's own gateway with planes alpha (two shells), and beta (a Claude waiting for input),
 * plus a second gateway "build" whose host gpu-1 is failing.
 */
export function world(): Handlers {
  const snapshot = hubSnapshot({
    planes: planesModel(rows),
    sessions: [
      session(1, "alpha"),
      session(2, "alpha", { name: "server" }),
      session(3, "beta", { agent: "claude" }),
    ],
    agents: [agent("a1", "key-3", { state: { kind: "waiting", reason: "input" } })],
  });
  snapshot.gateways.push(
    gateway("https://build.example:7420", "build", [
      { key: { gateway: "https://build.example:7420", host: "build" } },
      {
        key: { gateway: "https://build.example:7420", host: "gpu-1" },
        status: { state: "error", phase: "ssh", message: "connection refused" },
      },
    ]),
  );
  let cc = ccSettings();
  return {
    snapshot: () => snapshot,
    cc_settings: () => cc,
    cc_settings_set_accent: ({ accent }) => {
      cc = ccSettings({ accent: String(accent) });
      return cc;
    },
    plane_list_dir: ({ path }) =>
      path === ""
        ? [
            { name: "projects", kind: "directory", ignored: false },
            { name: "README.md", kind: "file", ignored: false },
            { name: "plane.toml", kind: "file", ignored: false },
            { name: "node_modules", kind: "directory", ignored: true },
          ]
        : [],
    project_list: () => [
      { name: "sos/api", sourceRepoPresent: true },
      { name: "sos/web", sourceRepoPresent: true },
      { name: "lost", sourceRepoPresent: false },
    ],
    plane_source_control: () => [
      repo("api", {
        unstaged: [{ path: "src/main.rs", kind: "modified", from: null }],
        staged: [{ path: "README.md", kind: "added", from: null }],
      }),
      repo("web"),
    ],
    plane_file_diff: () => ({ kind: "plain" }),
    plane_read_file: ({ path }) => ({
      kind: "text",
      contents: String(path).endsWith(".md") ? README : PLANE_TOML,
    }),
    host_settings_get: () =>
      hostSettings(
        { version: 1, env: { EDITOR: "nvim", LESS: false }, terminal: { shell: "/bin/zsh" } },
        { pendingRestart: true },
      ),
    daemon_info: () => ({ status: connectedDaemon() }),
  };
}
