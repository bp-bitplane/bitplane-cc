import type { SessionOpenAgent } from "@bitplane/protocol/schema";
import { agentKindName } from "@bitplane/ui/patterns";
import type { DaemonView, PlaneView } from "./daemonView";

export interface LauncherItem {
  readonly id: string;
  readonly label: string;
  // The agent kind, or null for a terminal; picks the icon.
  readonly kind: string | null;
  readonly disabled: boolean;
  readonly reason?: string;
  // What `session.open` runs; null for the login shell.
  readonly agent: SessionOpenAgent | null;
}

// What can be started in a plane: a terminal, each agent kind the daemon knows
// (an unavailable one disabled, with why), then the plane's agent sessions to resume.
export function launcherItems(daemon: DaemonView, plane: PlaneView): LauncherItem[] {
  return [
    { id: "terminal", label: "Terminal", kind: null, disabled: false, agent: null },
    ...daemon.kinds.map(
      (k): LauncherItem => ({
        id: `kind:${k.kind}`,
        label: agentKindName(k.kind),
        kind: k.kind,
        disabled: !k.available,
        reason: k.available ? undefined : (k.error ?? "unavailable"),
        agent: { kind: k.kind, resume: null, cwd: null },
      }),
    ),
    ...daemon.agents
      .filter(
        (a) =>
          a.state.kind === "exited" &&
          a.session === null &&
          (a.cwd === plane.root || a.cwd.startsWith(`${plane.root}/`)),
      )
      .map(
        (a): LauncherItem => ({
          id: `resume:${a.agentSession}`,
          label: `Resume ${a.name ?? a.agentSession}`,
          kind: a.kind,
          disabled: false,
          agent: { kind: a.kind, resume: a.agentSession, cwd: a.cwd },
        }),
      ),
  ];
}
