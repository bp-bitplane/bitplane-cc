import type { Agent, SessionOpenAgent } from "@bitplane/protocol/schema";
import { agentKindName } from "@bitplane/ui/patterns";
import { reducerOf } from "../adjutant/reducers";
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
  // It opens in an Adjutant tab instead of a terminal.
  readonly adjutant?: boolean;
}

// What can be started in a plane: a terminal, each agent kind the daemon knows
// (an unavailable one disabled, with why) in a terminal and in an Adjutant tab, then the plane's agent sessions to resume.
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
    ...adjutantItems(daemon),
    ...resumableAgents(daemon, plane).map(
      (a): LauncherItem => ({
        id: `resume:${a.agentSession}`,
        label: `Resume ${a.name ?? a.agentSession}`,
        kind: a.kind,
        disabled: false,
        agent: resumeOf(a),
      }),
    ),
  ];
}

// None from a daemon without the module, or for a kind whose conversations cc can't show.
function adjutantItems({ adjutant, kinds }: DaemonView): LauncherItem[] {
  if (!adjutant.on && adjutant.reason === undefined) return [];
  return kinds
    .filter((k) => reducerOf(k.kind) !== undefined)
    .map((k) => {
      const off = adjutant.on ? undefined : adjutant.reason;
      const reason = off ?? (k.available ? undefined : (k.error ?? "unavailable"));
      return {
        id: `adjutant:${k.kind}`,
        label: `${agentKindName(k.kind)} in an Adjutant tab`,
        kind: k.kind,
        disabled: reason !== undefined,
        reason,
        agent: { kind: k.kind, resume: null, cwd: null },
        adjutant: true,
      };
    });
}

// The plane's agent sessions that ended without a tab left, which can resume where they ran.
export function resumableAgents(daemon: DaemonView, plane: PlaneView): Agent[] {
  return daemon.agents.filter(
    (a) =>
      a.state.kind === "exited" &&
      a.session === null &&
      (a.cwd === plane.root || a.cwd.startsWith(`${plane.root}/`)),
  );
}

export const resumeOf = (agent: Agent): SessionOpenAgent => ({
  kind: agent.kind,
  resume: agent.agentSession,
  cwd: agent.cwd,
});
