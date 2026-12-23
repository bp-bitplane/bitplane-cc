import { FileDiff } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "#components/button";
import { cn } from "#lib/cn";
import { KindIcon } from "../kind-icon";
import { DiffCounts } from "./steps";

export function UserMessage({ children }: { children: ReactNode }) {
  return (
    <div className="max-w-[80%] self-end rounded-lg rounded-br-sm bg-primary-soft px-3 py-2 text-base whitespace-pre-wrap select-text">
      {children}
    </div>
  );
}

/** Claude's side of one turn: Prose and Steps in the order they came, then how it ended. */
export function AgentTurn({
  running = false,
  footer,
  children,
}: {
  running?: boolean;
  /** What the turn ran with and cost, e.g. "Opus · 48s · $0.17". */
  footer?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full border bg-card">
        <KindIcon kind="claude" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-4 pt-0.5">
        {children}
        {running && (
          <span className="animate-agent-pulse text-sm text-muted-foreground">Working…</span>
        )}
        {footer && <span className="text-xs text-muted-foreground">{footer}</span>}
      </div>
    </div>
  );
}

/** What Claude says, the focus of the conversation. Styles the plain elements a Markdown renderer emits. */
export function Prose({ children }: { children: ReactNode }) {
  return <div className={PROSE}>{children}</div>;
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

/** Why a turn failed, in Claude's own words. */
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

const PROSE = cn(
  "flex flex-col gap-3 text-lg leading-6 select-text [&_strong]:font-semibold",
  "[&_a]:text-primary-text [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:pl-3",
  "[&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6",
  "[&_code]:font-mono [&_:not(pre)>code]:rounded-sm [&_:not(pre)>code]:bg-accent [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:text-base",
  "[&_pre]:overflow-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:bg-panel [&_pre]:p-3 [&_pre]:text-sm",
  "[&_table]:border-collapse [&_table]:text-base [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:bg-card [&_th]:px-2 [&_th]:py-1 [&_th]:text-left",
);
