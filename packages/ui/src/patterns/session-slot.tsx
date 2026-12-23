import type { ReactNode } from "react";
import { cn } from "#lib/cn";
import { KindIcon, type SessionKind } from "./kind-icon";

export type AgentState = "idle" | "busy" | "waiting" | "resuming" | "exited";

/**
 * An agent's state as a dot; `label` overrides the state name, e.g. "waiting for permission".
 * Set `--slot-bg` on an ancestor to the surface it sits on, so its ring cuts the icon cleanly.
 */
export function AgentStateBadge({
  state,
  label = state,
  className,
}: {
  state: AgentState;
  label?: string;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={`Agent ${label}`}
      title={`Agent ${label}`}
      data-state={state}
      className={cn(
        "absolute -right-0.5 -bottom-0.5 size-2 rounded-full border-[1.5px] bg-(--slot-bg,var(--background)) shadow-[0_0_0_1.5px_var(--slot-bg,var(--background))]",
        STATE_CLASS[state],
        className,
      )}
    />
  );
}

/** A session's kind icon, or its tab number while the go-to-tab modifier is held. */
export function SessionSlot({
  kind,
  icon,
  agentState,
  agentLabel,
  number,
  className,
}: {
  kind: SessionKind;
  /** Replaces the kind icon, e.g. with an AdjutantIcon. */
  icon?: ReactNode;
  agentState?: AgentState;
  agentLabel?: string;
  number?: number;
  className?: string;
}) {
  return (
    <span className={cn("relative grid size-4 shrink-0 place-items-center", className)}>
      {number !== undefined ? (
        <span className="font-mono text-sm leading-none font-semibold tabular-nums">{number}</span>
      ) : (
        (icon ?? <KindIcon kind={kind} />)
      )}
      {agentState && <AgentStateBadge state={agentState} label={agentLabel} />}
    </span>
  );
}

const STATE_CLASS: Record<AgentState, string> = {
  idle: "border-muted-foreground",
  busy: "animate-agent-pulse border-primary bg-primary",
  waiting: "border-warning bg-warning",
  resuming: "border-dashed border-primary",
  exited: "border-faint-foreground",
};
