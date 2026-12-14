import { agentKindName, AgentOverlay as Overlay } from "@bitplane/ui/patterns";
import type { SessionInfo } from "../ipc";
import { findPlane, hasAgentLink } from "../store/selectors";
import { closeSession, restartSession, useStore } from "../store/store";

/**
 * Over an agent terminal's frozen screen once its agent exited or couldn't
 * start. OK closes the tab; the other button relaunches it, resuming the
 * agent session when the tab has one.
 */
export function AgentOverlay({ session, visible }: { session: SessionInfo; visible: boolean }) {
  const linked = useStore((s) => hasAgentLink(s, session));
  const planeGone = useStore((s) => findPlane(s, session.planeId)?.kind === "gone");
  const { status } = session;
  if (status.kind === "running") return null;
  const name = agentKindName(session.agent ?? "");
  const failed = status.kind === "spawnFailed";
  return (
    <Overlay
      title={failed ? `${name} couldn't start` : `${name} exited`}
      detail={status.kind === "exited" && status.code !== 0 ? ` (code ${status.code})` : undefined}
      error={failed ? status.error : undefined}
      actionLabel={failed ? "Retry" : linked ? "Resume" : "Start again"}
      gone={planeGone || session.rootGone}
      autoFocus={visible}
      onAction={() => void restartSession(session.id)}
      onOk={() => void closeSession(session.id)}
    />
  );
}

/** Whether the session shows the overlay instead of taking keystrokes. */
export function agentOverlaid(session: SessionInfo): boolean {
  return session.agent !== null && session.status.kind !== "running";
}
