import { Bot, SquareTerminal } from "lucide-react";
import { cn } from "#lib/cn";

/** What a session runs: a terminal (`null`), Claude, or another agent kind. */
export type SessionKind = string | null;

export function KindIcon({ kind, className }: { kind: SessionKind; className?: string }) {
  if (kind === null) {
    return (
      <SquareTerminal
        size={SIZE}
        className={cn("shrink-0", className)}
        data-kind="terminal"
        aria-hidden
      />
    );
  }
  if (kind === "claude") return <ClaudeIcon className={className} />;
  return <Bot size={SIZE} className={cn("shrink-0", className)} data-kind="agent" aria-hidden />;
}

export function agentKindName(kind: string): string {
  return kind === "claude" ? "Claude" : kind;
}

function ClaudeIcon({ className }: { className?: string }) {
  return (
    <svg
      width={SIZE}
      height={SIZE}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      className={cn("shrink-0 text-brand-claude", className)}
      data-kind="claude"
      aria-hidden
    >
      <path d="M12 9.5V2M13.8 10.2l3.9-3.9M14.5 12H22M13.8 13.8l4.2 4.2M12 14.5V22M10.2 13.8l-3.9 3.9M9.5 12H2M10.2 10.2L6 6" />
    </svg>
  );
}

const SIZE = 14;
