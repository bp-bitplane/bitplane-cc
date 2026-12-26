import { Ban, Bot, ChevronRight, CircleDashed, Hand, ShieldX, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { stopFollowing } from "#components/message-scroller";
import { Popover, PopoverContent, PopoverTrigger } from "#components/popover";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "#components/trace";
import { cn } from "#lib/cn";

/**
 * `denied`: the user or a rule refused the call. `interrupted`: the turn stopped before it ended.
 * Neither is a failure.
 */
export type StepState = "done" | "running" | "waiting" | "failed" | "denied" | "interrupted";

/** What the agent did between two pieces of prose: ToolSteps and Thinking, one line each. */
export function Steps({ children }: { children: ReactNode }) {
  return <Trace>{children}</Trace>;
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
  const label = (
    <>
      <TraceTitle>{tool}</TraceTitle>
      <TraceDescription className="font-mono text-xs">{detail}</TraceDescription>
      {counts}
    </>
  );
  if (state === "waiting") {
    return (
      <div className="mt-2 overflow-hidden rounded-md border border-warning-border bg-card">
        <TraceLine className="h-8 px-3 text-sm">
          <Hand className="size-3.5 shrink-0 text-warning" aria-label="Waiting for your answer" />
          {label}
        </TraceLine>
        <div className="border-t bg-background">{children}</div>
      </div>
    );
  }
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={TRACE_STATUS[state]}>
          <StepIcon state={state} />
          {label}
          {NOT_DONE.has(state) && <span className="shrink-0 text-xs">{state}</span>}
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className={BOX}>{children}</TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

/**
 * One sub-agent, a line that opens to what the main agent asked of it and what it answered (`children`).
 * While it runs, a second line says what it is doing.
 */
export function SubAgentStep({
  id,
  agent,
  task,
  state = "done",
  activity,
  stats,
  prompt,
  children,
}: {
  /** Its element id, for a RunningAgents line to scroll to. */
  id?: string;
  /** The kind of sub-agent, e.g. "Explore". */
  agent: string;
  /** The main agent's short name for the job. */
  task: string;
  state?: Exclude<StepState, "waiting">;
  /** Its latest tool call, shown while it runs. */
  activity?: string;
  /** How much it did so far, e.g. "12 tools · 34s". */
  stats?: string;
  prompt: string;
  /** Its final answer, or why it failed. */
  children?: ReactNode;
}) {
  return (
    <TraceCollapsible id={id}>
      <TraceCollapsibleTrigger>
        <TraceLine status={TRACE_STATUS[state]}>
          <StepIcon state={state} />
          <Bot className="size-3.5 shrink-0" aria-hidden />
          <TraceTitle>{agent}</TraceTitle>
          <TraceDescription className="flex-1">{task}</TraceDescription>
          <span className="shrink-0 text-xs">{NOT_DONE.has(state) ? state : stats}</span>
        </TraceLine>
        {state === "running" && activity && (
          <span className="max-w-full truncate pb-1 pl-10.5 font-mono text-xs">{activity}</span>
        )}
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className={cn(BOX, "select-text")}>
        <div className="border-b px-3 py-2 text-sm whitespace-pre-wrap text-muted-foreground">
          {prompt}
        </div>
        <div className="px-3 py-2">
          {children ?? (
            <span className="text-sm text-muted-foreground">
              {state === "running" ? "No answer yet" : "It gave no answer"}
            </span>
          )}
        </div>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

export interface RunningAgent {
  /** The `id` of its SubAgentStep. */
  id: string;
  agent: string;
  task: string;
  /** How long it has run, e.g. "38s". */
  elapsed: string;
}

/**
 * How many sub-agents are at work, in the Composer, so it stays in view when the conversation is
 * scrolled. It opens a list of them, where a click goes to the agent's SubAgentStep.
 */
export function RunningAgents({ agents }: { agents: RunningAgent[] }) {
  const [open, setOpen] = useState(false);
  if (agents.length === 0) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm px-1.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground data-popup-open:text-foreground">
        <CircleDashed className="size-3 animate-spin text-primary" aria-hidden />
        {agents.length} {agents.length === 1 ? "agent" : "agents"}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        aria-label="Running agents"
        className="flex max-h-80 w-90 max-w-none flex-col overflow-y-auto p-1"
      >
        {agents.map(({ id, agent, task, elapsed }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setOpen(false);
              showStep(id);
            }}
            className="flex h-6.5 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left outline-none hover:bg-accent focus-visible:bg-accent"
          >
            <span className="shrink-0 text-muted-foreground">{agent}</span>
            <span className="min-w-0 flex-1 truncate">{task}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{elapsed}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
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
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <StepIcon state="done" />
          <TraceTitle>Thought process</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="ml-1.5 border-l pl-3 text-sm text-muted-foreground italic select-text">
        {children}
      </TraceCollapsibleContent>
    </TraceCollapsible>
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

function showStep(id: string) {
  const step = document.getElementById(id);
  if (!step) return;
  stopFollowing(step);
  step.scrollIntoView({ block: "center" });
}

function StepIcon({ state }: { state: Exclude<StepState, "waiting"> }) {
  return (
    <TraceIcon>
      {state === "done" && (
        <ChevronRight className="group-aria-expanded/trace:rotate-90" aria-hidden />
      )}
      {state === "running" && (
        <CircleDashed className="animate-spin text-primary" aria-label="Running" />
      )}
      {state === "failed" && <X className="text-destructive" aria-label="Failed" />}
      {state === "denied" && <ShieldX className="text-warning" aria-hidden />}
      {state === "interrupted" && <Ban aria-hidden />}
    </TraceIcon>
  );
}

const TRACE_STATUS = {
  done: undefined,
  running: "running",
  failed: "error",
  denied: "interrupted",
  interrupted: "interrupted",
} as const;

/** The states a step says in words. */
const NOT_DONE = new Set<StepState>(["denied", "interrupted"]);

/** What a step opens to. */
const BOX = "max-h-80 overflow-auto rounded-md border bg-background";
