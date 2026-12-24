import { CircleStop, FileDiff } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "#components/button";
import { MessageScrollerItem } from "#components/message-scroller";
import { cn } from "#lib/cn";
import { KindIcon } from "../kind-icon";
import { DiffCounts } from "./steps";

/** The shape of what the user wrote, sent or queued. */
export const USER_BUBBLE =
  "rounded-lg rounded-br-sm bg-primary-soft px-3 py-2 text-base whitespace-pre-wrap";

export function UserMessage({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <MessageScrollerItem
      messageId={id}
      scrollAnchor
      className={cn(USER_BUBBLE, "max-w-[80%] self-end select-text")}
    >
      {children}
    </MessageScrollerItem>
  );
}

/** The agent's side of one turn: Prose and Steps in the order they came, then how it ended. */
export function AgentTurn({
  id,
  kind,
  running = false,
  status = "Working…",
  footer,
  children,
}: {
  /** Stable, so the reader keeps their place when older messages load above. */
  id?: string;
  /** The agent kind, as KindIcon takes it. */
  kind: string;
  running?: boolean;
  /** What a running turn says at its end. */
  status?: string;
  /** What the turn ran with and cost, e.g. "Opus · 48s · $0.17". */
  footer?: string;
  children: ReactNode;
}) {
  return (
    <MessageScrollerItem messageId={id} className="flex gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full border bg-card">
        <KindIcon kind={kind} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-4 pt-0.5">
        {children}
        {running && (
          <span className="animate-agent-pulse text-sm text-muted-foreground">{status}</span>
        )}
        {footer && <span className="text-xs text-muted-foreground">{footer}</span>}
      </div>
    </MessageScrollerItem>
  );
}

export interface ChangedFile {
  path: string;
  added: number;
  removed: number;
}

/** The files a finished turn changed; a row opens the file as a file tab. */
export function ChangedFiles({
  files,
  onOpen,
}: {
  files: ChangedFile[];
  onOpen?: (path: string) => void;
}) {
  const sum = (key: "added" | "removed") => files.reduce((n, file) => n + file[key], 0);
  return (
    <div className="overflow-hidden rounded-md border">
      <div className="flex items-center gap-2 border-b px-3 py-1.5 text-sm">
        <FileDiff className="size-3.5 text-muted-foreground" aria-hidden />
        <span className="flex-1">
          Changed {files.length} {files.length === 1 ? "file" : "files"}
        </span>
        <DiffCounts added={sum("added")} removed={sum("removed")} />
      </div>
      {files.map((file) => (
        <button
          key={file.path}
          type="button"
          title="Open as a file tab"
          onClick={() => onOpen?.(file.path)}
          className="flex w-full cursor-pointer items-center gap-2 px-3 py-1 text-left font-mono text-sm outline-none hover:bg-accent focus-visible:bg-accent"
        >
          <span className="min-w-0 flex-1 truncate">{file.path}</span>
          <DiffCounts added={file.added} removed={file.removed} />
        </button>
      ))}
    </div>
  );
}

/**
 * Why a turn ended early without failing: the user stopped it, or it reached a limit. `onContinue`
 * offers to go on where a limit cut it.
 */
export function TurnStopped({
  children,
  onContinue,
}: {
  children: ReactNode;
  onContinue?: () => void;
}) {
  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-md border px-3 py-2 text-muted-foreground"
    >
      <CircleStop className="size-3.5 shrink-0" aria-hidden />
      <span className="flex-1 select-text">{children}</span>
      {onContinue && (
        <Button size="sm" variant="outline" onClick={onContinue}>
          Continue
        </Button>
      )}
    </div>
  );
}

/** Why a turn failed, in the agent's own words. */
export function TurnError({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-md border border-destructive-border bg-destructive-bg px-3 py-2 text-destructive"
    >
      <span className="flex-1 select-text">{children}</span>
      <Button size="sm" variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
