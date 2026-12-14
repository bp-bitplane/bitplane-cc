import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "#lib/cn";

/**
 * A command's output as it streams in: the create log and the post-create script log. It follows
 * its tail as text arrives.
 */
export function LogView({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLPreElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever the text grows
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [text]);
  return (
    <pre
      ref={ref}
      role="log"
      aria-label="Log"
      className={cn(
        "m-0 min-h-30 flex-1 overflow-auto rounded-md border bg-panel px-3 py-2 font-mono text-sm leading-relaxed break-all whitespace-pre-wrap text-muted-foreground select-text",
        className,
      )}
    >
      {text}
    </pre>
  );
}

/** bp's error envelope: the message, its details, and the remedy in normal text. */
export function FailureEnvelope({
  message,
  details = [],
  remedy,
  boxed = false,
  children,
}: {
  message: string;
  details?: ReactNode[];
  remedy?: string;
  boxed?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-1.5 text-destructive select-text",
        boxed && "rounded-md border border-destructive-border bg-destructive-bg px-3 py-2",
      )}
    >
      <p className="m-0">{message}</p>
      {details.length > 0 && (
        <ul className="my-1 pl-4">
          {details.map((detail, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: details have no identity of their own
            <li key={index}>{detail}</li>
          ))}
        </ul>
      )}
      {remedy && <p className="m-0 text-foreground">{remedy}</p>}
      {children}
    </div>
  );
}

/** The Main area while a plane is created: its phases, the live log and what to do next. */
export function CreateProgress({
  title,
  phases,
  current = 0,
  log,
  startedBy,
  failure,
  actions,
}: {
  title: string;
  /** Left out when nothing was created, as cc shows no phases then. */
  phases?: string[];
  current?: number;
  log: string;
  startedBy?: string;
  failure?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-6 py-6 select-text">
      <h2 className="m-0 text-lg font-bold">{title}</h2>
      {startedBy && <p className="m-0 text-sm text-faint-foreground">Started by {startedBy}</p>}
      {phases && (
        <ol aria-label="Phase" className="m-0 flex list-none gap-4 p-0 text-faint-foreground">
          {phases.map((phase, index) => (
            <li
              key={phase}
              aria-current={index === current ? "step" : undefined}
              className={cn(
                index < current && "text-muted-foreground",
                index === current && "font-semibold text-primary",
              )}
            >
              {phase}
            </li>
          ))}
        </ol>
      )}
      {failure}
      <LogView text={log} />
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}
