import { Bug, RotateCw, X } from "lucide-react";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";
import type { Tone } from "./tone";

export type DaemonStatus = "connected" | "connecting" | "restarting" | "failed" | "stopped";

export interface DaemonFact {
  label: string;
  value: string;
  tone?: Tone;
  mono?: boolean;
}

/** The session daemon's status at the top of a Host page in Settings. */
export function DaemonCard({
  status,
  summary,
  facts = [],
  error,
  restartAttention = false,
  restartDisabled = false,
  restartTitle = "Restart the daemon",
  onInfo,
  onRestart,
  onDismissError,
}: {
  status: DaemonStatus;
  summary: string;
  facts?: DaemonFact[];
  error?: string;
  restartAttention?: boolean;
  restartDisabled?: boolean;
  restartTitle?: string;
  onInfo?: () => void;
  onRestart?: () => void;
  onDismissError?: () => void;
}) {
  return (
    <section
      aria-label="Session daemon"
      className="my-1 mb-4 rounded-lg border bg-accent px-3 py-2 text-base"
    >
      <div className="flex items-center gap-2">
        <span className={cn("size-2 rounded-full", DOT[status])} data-state={status} />
        <b>Session daemon</b>
        <span className="text-muted-foreground">{summary}</span>
        <span className="flex-1" />
        <IconButton
          label="Session daemon info"
          onClick={onInfo}
          className="size-7 hover:not-disabled:bg-panel"
        >
          <Bug />
        </IconButton>
        <IconButton
          label="Restart daemon"
          title={restartTitle}
          disabled={restartDisabled}
          onClick={onRestart}
          className={cn(
            "size-7 hover:not-disabled:bg-panel",
            restartAttention &&
              "not-disabled:bg-primary-soft not-disabled:text-primary-text not-disabled:shadow-[inset_0_0_0_1px_var(--primary)]",
          )}
        >
          <RotateCw />
        </IconButton>
      </div>
      {facts.length > 0 && (
        <dl className="m-0 mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {facts.map((fact) => (
            <div key={fact.label} className="flex gap-1.5">
              <dt className="text-faint-foreground">{fact.label}</dt>
              <dd
                className={cn(
                  "m-0 text-muted-foreground",
                  fact.mono && "font-mono",
                  fact.tone && FACT_TONE[fact.tone],
                )}
              >
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {error && (
        <p className="m-0 mt-2 flex items-center gap-1.5 text-sm text-destructive">
          {error}
          {onDismissError && (
            <IconButton
              size="icon-xs"
              label="Dismiss"
              onClick={onDismissError}
              className="text-current hover:not-disabled:text-current"
            >
              <X />
            </IconButton>
          )}
        </p>
      )}
    </section>
  );
}

const DOT: Record<DaemonStatus, string> = {
  connected: "bg-success",
  connecting: "bg-warning",
  restarting: "bg-warning",
  failed: "bg-destructive",
  stopped: "bg-faint-foreground",
};

const FACT_TONE: Record<Tone, string> = {
  pending: "text-primary-text",
  warning: "text-warning",
  destructive: "text-destructive",
};
