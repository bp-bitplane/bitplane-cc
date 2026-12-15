import { Bug, RotateCw, X } from "lucide-react";
import { Button, IconButton } from "#components/button";
import { cn } from "#lib/cn";
import { BehindMark } from "./host";
import type { Tone } from "./tone";

export type DaemonStatus = "connected" | "connecting" | "restarting" | "failed" | "stopped";

export interface DaemonFact {
  label: string;
  value: string;
  tone?: Tone;
  mono?: boolean;
}

/**
 * The session daemon's status at the top of a Host page in Settings. `update` swaps Restart for
 * Update; a `userRun` daemon is restarted on its host, so the card offers neither.
 */
export function DaemonCard({
  status,
  summary,
  facts = [],
  error,
  update,
  userRun,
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
  /** The gateway's newer daemon version. */
  update?: string;
  /** Why cc can't restart it. */
  userRun?: string;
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
      className="rounded-lg border bg-accent px-3 py-2 text-base"
    >
      <div className="flex items-center gap-2">
        <span className={cn("size-2 rounded-full", DOT[status])} data-state={status} />
        <b>Session daemon</b>
        <span className="text-muted-foreground">{summary}</span>
        {update && <BehindMark version={update} />}
        <span className="flex-1" />
        <IconButton
          label="Session daemon info"
          onClick={onInfo}
          className="size-7 hover:not-disabled:bg-panel"
        >
          <Bug />
        </IconButton>
        {!userRun && update && (
          <Button
            size="sm"
            disabled={restartDisabled}
            title={`Restart on ${update}`}
            onClick={onRestart}
          >
            Update
          </Button>
        )}
        {!userRun && !update && (
          <IconButton
            label="Restart daemon"
            title={restartTitle}
            data-attention={restartAttention}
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
        )}
      </div>
      {userRun && <p className="m-0 mt-2 text-sm text-muted-foreground">{userRun}</p>}
      {update && (
        <p className="m-0 mt-2 text-sm text-muted-foreground">Update available: {update}</p>
      )}
      <Facts facts={facts} />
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

export type GatewayStatus = "connected" | "connecting" | "failed";

/**
 * A gateway's status at the top of its Settings page; a failed one shows its error and Retry.
 * `onRestart` offers Restart; `outside` says why a gateway cc didn't start can't be restarted here.
 */
export function GatewayCard({
  status,
  summary,
  facts = [],
  error,
  outside,
  restartAttention = false,
  restartDisabled = false,
  restartTitle = "Restart the gateway",
  onRetry,
  onRestart,
}: {
  status: GatewayStatus;
  summary: string;
  facts?: DaemonFact[];
  error?: string;
  outside?: string;
  restartAttention?: boolean;
  restartDisabled?: boolean;
  restartTitle?: string;
  onRetry?: () => void;
  onRestart?: () => void;
}) {
  return (
    <section aria-label="Gateway" className="rounded-lg border bg-accent px-3 py-2 text-base">
      <div className="flex min-h-7 items-center gap-2">
        <span className={cn("size-2 rounded-full", DOT[status])} data-state={status} />
        <b>Gateway</b>
        <span className="text-muted-foreground">{summary}</span>
        <span className="flex-1" />
        {status === "failed" && (
          <Button size="sm" onClick={onRetry}>
            Retry
          </Button>
        )}
        {status !== "failed" && (onRestart || outside) && (
          <IconButton
            label="Restart gateway"
            title={outside ?? restartTitle}
            data-attention={restartAttention}
            disabled={restartDisabled || outside !== undefined}
            onClick={onRestart}
            className={cn(
              "size-7 hover:not-disabled:bg-panel",
              restartAttention &&
                "not-disabled:bg-primary-soft not-disabled:text-primary-text not-disabled:shadow-[inset_0_0_0_1px_var(--primary)]",
            )}
          >
            <RotateCw />
          </IconButton>
        )}
      </div>
      {outside && <p className="m-0 mt-2 text-sm text-muted-foreground">{outside}</p>}
      <Facts facts={facts} />
      {error && <p className="m-0 mt-2 text-sm text-destructive">{error}</p>}
    </section>
  );
}

function Facts({ facts }: { facts: DaemonFact[] }) {
  if (facts.length === 0) return null;
  return (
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
  );
}

const DOT: Record<DaemonStatus | GatewayStatus, string> = {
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
