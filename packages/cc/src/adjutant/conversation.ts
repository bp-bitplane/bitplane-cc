/** What an Adjutant tab shows, whichever agent runs in it. */
export interface Conversation {
  readonly turns: readonly Turn[];
  /** What the agent waits for an answer to, oldest first. */
  readonly asks: readonly Ask[];
  /** Commands and sub-agents that go on when their turn has ended. */
  readonly background: readonly BackgroundWork[];
  /** As the agent names it; unknown until it reports one. */
  readonly permissionMode?: string;
  /** In US dollars, all turns together. */
  readonly cost: number;
  /** Tokens the last request sent; the size of the window is the daemon's to say. */
  readonly contextUsed?: number;
}

export interface Turn {
  readonly id: string;
  /** What the user wrote; none for a turn the agent started itself. */
  readonly prompt?: string;
  readonly parts: readonly Part[];
  /** The message being written, until it's complete and becomes a part. */
  readonly live?: ProsePart;
  readonly model?: string;
  /** None while the turn runs. */
  readonly end?: TurnEnd;
  readonly durationMs?: number;
  readonly cost?: number;
}

export type TurnEnd =
  /** `stopped` by the user, `cut` by a daemon restart, or at the agent's `limit` of steps. */
  | { readonly type: "done" | "stopped" | "cut" | "limit" }
  | { readonly type: "failed"; readonly message: string };

export type Part = ProsePart | Step;
export type Step = ToolPart | AgentPart;

export interface ProsePart {
  readonly type: "text" | "thinking";
  readonly text: string;
}

/** `denied`: the user or a rule refused the call. `interrupted`: it was still open at a stop. */
export type StepState = "running" | "waiting" | "done" | "failed" | "denied" | "interrupted";

interface StepBase {
  readonly id: string;
  readonly state: StepState;
  /** It goes on when its turn has ended. */
  readonly background?: boolean;
  /** What a tool returned, or a sub-agent's answer. */
  readonly output?: string;
}

export interface ToolPart extends StepBase {
  readonly type: "tool";
  /** Its name for the user, e.g. "Edit" or "Plan". */
  readonly tool: string;
  /** What it ran on: a path, a pattern or a command. */
  readonly detail: string;
  /** An edit's lines, each starting with "+", "-" or a space. */
  readonly diff?: readonly string[];
}

/** A sub-agent, without its transcript. */
export interface AgentPart extends StepBase {
  readonly type: "agent";
  /** The agent's own id for it, once it has started. */
  readonly agentId?: string;
  /** The kind of sub-agent, e.g. "Explore". */
  readonly agent: string;
  /** The main agent's short name for the job. */
  readonly task: string;
  readonly prompt: string;
  /** In epoch ms. */
  readonly startedAt: number;
  /** What it does now. */
  readonly activity?: string;
  /** How many tools it has used. */
  readonly tools?: number;
  readonly durationMs?: number;
}

export interface BackgroundWork {
  readonly id: string;
  readonly label: string;
}

export type Ask = {
  readonly id: string;
  /** The call that waits. A sub-agent's call has no part. */
  readonly stepId: string;
  /** The AgentPart that asks, when it isn't the main agent. */
  readonly agentStepId?: string;
} & (
  | ({
      readonly type: "approval";
      readonly action: "command" | "edit" | "other";
    } & Pick<ToolPart, "tool" | "detail" | "diff">)
  | { readonly type: "plan"; readonly plan: string }
  | { readonly type: "questions"; readonly questions: readonly Question[] }
);

export interface Question {
  /** What its answer is filed under. */
  readonly id: string;
  readonly question: string;
  readonly multiple: boolean;
  readonly options: readonly { readonly label: string; readonly description?: string }[];
}

export const EMPTY_CONVERSATION: Conversation = { turns: [], asks: [], background: [], cost: 0 };

export function startTurn(c: Conversation, turn: Pick<Turn, "id" | "prompt">): Conversation {
  return { ...c, turns: [...c.turns, { ...turn, parts: [] }] };
}

/**
 * The agent takes up a message that waited: what it did in that turn until now was a turn of its own.
 */
export function takeUp(c: Conversation, id: string): Conversation {
  const last = c.turns.at(-1);
  if (last?.id !== id || (last.parts.length === 0 && !last.end)) return c;
  const { prompt, ...own } = last;
  const turns = [...c.turns.slice(0, -1), { ...own, id: `turn-${c.turns.length - 1}` }];
  return startTurn({ ...c, turns }, { id, prompt });
}

/** Changes the running turn; without one, the agent has started a turn itself. */
export function inTurn(c: Conversation, change: (turn: Turn) => Turn): Conversation {
  const last = c.turns.at(-1);
  if (!last || last.end) return inTurn(startTurn(c, { id: `turn-${c.turns.length}` }), change);
  return { ...c, turns: [...c.turns.slice(0, -1), change(last)] };
}

/** Changes the step with this id, in whichever turn it is; an unknown id changes nothing. */
export function inStep(c: Conversation, id: string, change: (step: Step) => Step): Conversation {
  const isStep = (part: Part): part is Step => "id" in part && part.id === id;
  const at = c.turns.findLastIndex((turn) => turn.parts.some(isStep));
  const turn = c.turns[at];
  if (!turn) return c;
  const parts = turn.parts.map((part) => (isStep(part) ? change(part) : part));
  return { ...c, turns: c.turns.with(at, { ...turn, parts }) };
}

/** Ends the running turn. What is still open in it was interrupted, except background work. */
export function endTurn(
  c: Conversation,
  end: Required<Pick<Turn, "end">> & Pick<Turn, "durationMs" | "cost">,
): Conversation {
  return inTurn(c, ({ live: _, ...turn }) => ({
    ...turn,
    ...end,
    parts: turn.parts.map((part) => ("background" in part ? part : interrupt(part))),
  }));
}

/** The agent's process is gone, and with it all it had open. */
export function processEnded(c: Conversation): Conversation {
  const turns = c.turns.map((turn) => ({ ...turn, parts: turn.parts.map(interrupt) }));
  return { ...c, turns, asks: [], background: [] };
}

export function isRunning(c: Conversation): boolean {
  const last = c.turns.at(-1);
  return last !== undefined && !last.end;
}

export function openAsk(c: Conversation, ask: Ask): Conversation {
  const next = { ...c, asks: [...c.asks, ask] };
  return inStep(next, ask.stepId, (step) => ({ ...step, state: "waiting" }));
}

/** Answered or withdrawn: either way the agent goes on, and the call's result says how it went. */
export function closeAsk(c: Conversation, id: string): Conversation {
  const ask = c.asks.find((open) => open.id === id);
  if (!ask) return c;
  const next = { ...c, asks: c.asks.filter((open) => open !== ask) };
  return inStep(next, ask.stepId, (step) =>
    step.state === "waiting" ? { ...step, state: "running" } : step,
  );
}

function interrupt(part: Part): Part {
  const open = "state" in part && (part.state === "running" || part.state === "waiting");
  return open ? { ...part, state: "interrupted" } : part;
}

/** Without the message being written, whose rest won't come. */
export function dropLive(c: Conversation): Conversation {
  const last = c.turns.at(-1);
  if (!last?.live) return c;
  const { live: _, ...turn } = last;
  return { ...c, turns: [...c.turns.slice(0, -1), turn] };
}
