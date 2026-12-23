import { ChevronRight, CircleDashed, Hand, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { cn } from "#lib/cn";

export type StepState = "done" | "running" | "waiting" | "failed";

/** What Claude did between two pieces of prose: ToolSteps and Thinking, one line each. */
export function Steps({ children }: { children: ReactNode }) {
  return <div className="flex flex-col">{children}</div>;
}

/**
 * One tool call, a quiet line that opens to its diff or output (`children`). While it is `waiting`
 * for the user's answer it is a card, always open, so what they allow is in view.
 */
export function ToolStep({
  tool,
  detail,
  state = "done",
  counts,
  children,
}: {
  tool: string;
  /** What it ran on: a path, a pattern or a command. */
  detail: string;
  state?: StepState;
  counts?: ReactNode;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const label = (
    <>
      <span className={cn(state === "failed" && "text-destructive")}>{tool}</span>
      <span className="min-w-0 truncate font-mono text-xs">{detail}</span>
      {counts}
    </>
  );
  if (state === "waiting") {
    return (
      <div className="mt-2 overflow-hidden rounded-md border border-warning-border bg-card">
        <div className="flex h-8 items-center gap-2 px-3 text-sm">
          <Hand className="size-3.5 shrink-0 text-warning" aria-label="Waiting for your answer" />
          {label}
        </div>
        <div className="border-t bg-background">{children}</div>
      </div>
    );
  }
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={LINE}>
        {state === "done" && <Chevron open={open} />}
        {state === "running" && (
          <CircleDashed
            className="size-3 shrink-0 animate-spin text-primary"
            aria-label="Running"
          />
        )}
        {state === "failed" && (
          <X className="size-3 shrink-0 text-destructive" aria-label="Failed" />
        )}
        {label}
      </button>
      {open && (
        <div className="my-1 max-h-80 overflow-auto rounded-md border bg-background">
          {children}
        </div>
      )}
    </div>
  );
}

/** A tool's text output, as a ToolStep's content. */
export function StepOutput({ children }: { children: string }) {
  return (
    <pre className="m-0 px-3 py-2 font-mono text-sm whitespace-pre-wrap select-text">
      {children}
    </pre>
  );
}

export function Thinking({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={LINE}>
        <Chevron open={open} />
        Thought process
      </button>
      {open && (
        <div className="my-1 ml-1.5 border-l pl-3 text-sm text-muted-foreground italic select-text">
          {children}
        </div>
      )}
    </div>
  );
}

/** Lines added and removed. */
export function DiffCounts({ added, removed }: { added: number; removed: number }) {
  return (
    <span className="shrink-0 font-mono text-xs">
      <span className="text-success">+{added}</span>{" "}
      <span className="text-destructive">−{removed}</span>
    </span>
  );
}

function Chevron({ open }: { open: boolean }) {
  return <ChevronRight className={cn("size-3 shrink-0", open && "rotate-90")} aria-hidden />;
}

const LINE =
  "-mx-1.5 flex h-6 w-[calc(100%+12px)] cursor-pointer items-center gap-2 rounded-sm px-1.5 text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground";
