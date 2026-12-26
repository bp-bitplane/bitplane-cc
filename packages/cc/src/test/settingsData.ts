import type { Resolved, Settings } from "@bitplane/protocol/schema";

const RESOLVED: Resolved = {
  env: {},
  agentClaudeEnv: {},
  capture: { enabled: true, timeoutSecs: 5, status: "ok" },
  claudeCommand: { path: "/usr/bin/claude", source: "path" },
  shell: { path: "/bin/zsh", source: "fallback" },
};

// A `settings.get` reply for `document`, with nothing pending.
export function settingsReply(
  document: unknown,
  { revision = "r1", ...extra }: Partial<Settings> = {},
): Settings {
  return {
    path: "/home/me/.config/bitplane/settings.toml",
    revision,
    file: { status: "ok", document },
    loaded: { revision, status: "ok", warnings: [] },
    effective: RESOLVED,
    next: { ...RESOLVED, warnings: [] },
    pendingRestart: false,
    ...extra,
  };
}
