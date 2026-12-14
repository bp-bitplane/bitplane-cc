import { type AgentState, SessionSlot as Slot } from "@bitplane/ui/patterns";
import { useEffect, useState } from "react";
import type { SessionInfo } from "../ipc";
import type { Platform } from "../keymap";
import { agentOf, agentStateLabel } from "../store/selectors";
import { useStore } from "../store/store";

/**
 * A session's kind icon with its agent's state as a badge, or its tab number
 * while the go-to-tab modifier is held; the slot keeps its width either way.
 */
export function SessionSlot({
  session,
  position,
  numbered,
  className,
}: {
  session: SessionInfo;
  position: number;
  numbered: boolean;
  className?: string;
}) {
  const agent = useStore((s) => agentOf(s, session));
  const label = agent ? agentStateLabel(agent) : null;
  return (
    <Slot
      kind={session.agent}
      agentState={agent && label !== null ? (agent.state.kind as AgentState) : undefined}
      agentLabel={label ?? undefined}
      number={numbered ? position : undefined}
      className={className}
    />
  );
}
/** Whether the modifier of the go-to-tab shortcut (⌘ on macOS) is held down. */
export function useNumbersShown(platform: Platform): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const update = (e: KeyboardEvent) =>
      setHeld(platform === "mac" ? e.metaKey : e.ctrlKey && e.altKey);
    const release = () => setHeld(false);
    window.addEventListener("keydown", update, true);
    window.addEventListener("keyup", update, true);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", update, true);
      window.removeEventListener("keyup", update, true);
      window.removeEventListener("blur", release);
    };
  }, [platform]);
  return held;
}
