import {
  type AgentPart,
  type Ask,
  type Conversation,
  closeAsk,
  endTurn,
  inStep,
  inTurn,
  isRunning,
  openAsk,
  type Part,
  type ProsePart,
  processEnded,
  type Question,
  type StepState,
  startTurn,
  type TurnEnd,
  takeUp,
} from "../conversation";
import type { AdjutantRecord, DaemonMessage } from "../record";
import {
  type Block,
  blocks,
  type ClaudeMessage,
  type Input,
  type ToolResult,
  textOf,
  type Usage,
} from "./messages";

/** The conversation after one more record of a Claude Code session. */
export function reduce(c: Conversation, record: AdjutantRecord): Conversation {
  switch (record.from) {
    case "client": {
      const { type, id, text } = record.m;
      return type === "message" ? startTurn(c, { id, prompt: text }) : c;
    }
    case "daemon":
      return reduceDaemon(c, record.m);
    case "agent":
      try {
        return reduceMessage(c, record.m as ClaudeMessage, record.at);
      } catch {
        // A known message in a shape this version of cc doesn't know: one line is lost, not the tab.
        return c;
      }
  }
}

function reduceDaemon(c: Conversation, m: DaemonMessage): Conversation {
  switch (m.type) {
    case "answered":
      return closeAsk(c, m.ask);
    case "cut":
    case "closed": {
      const end = { type: m.type === "cut" ? "cut" : "stopped" } as const;
      return processEnded(isRunning(c) ? endTurn(c, { end }) : c);
    }
    case "spawn":
      return processEnded(c);
    default:
      return c;
  }
}

function reduceMessage(c: Conversation, m: ClaudeMessage, at: number): Conversation {
  // A sub-agent's own messages; its line follows from the task messages.
  if (m.parent_tool_use_id) return c;
  switch (m.type) {
    case "stream_event":
      return delta(c, m);
    case "assistant":
      return assistant(c, m, at);
    case "user":
      if (m.isReplay) return takeUp(c, m.uuid ?? "");
      return blocks(m.message?.content).reduce((next, block) => toolResult(next, block, m), c);
    case "control_request":
      return m.request?.subtype === "can_use_tool" ? openAsk(c, toAsk(c, m)) : c;
    case "control_cancel_request":
      return closeAsk(c, m.request_id ?? "");
    case "result":
      return result(c, m);
    case "system":
      return system(c, m);
    default:
      return c;
  }
}

function delta(c: Conversation, { event }: ClaudeMessage): Conversation {
  const { text, thinking } = event?.delta ?? {};
  const type = text ? "text" : "thinking";
  const added = text || thinking;
  if (!added) return c;
  return inTurn(c, (turn) => {
    const before = turn.live?.type === type ? turn.live.text : "";
    return { ...turn, live: { type, text: before + added } };
  });
}

function assistant(c: Conversation, m: ClaudeMessage, at: number): Conversation {
  // The turn's result says the same.
  if (m.is_api_error_message) return c;
  const { message } = m;
  const parts = blocks(message?.content).flatMap((block) => toParts(block, at));
  const next = inTurn(c, ({ live: _, ...turn }) => ({
    ...turn,
    model: message?.model ?? turn.model,
    parts: [...turn.parts, ...parts],
  }));
  return { ...next, contextUsed: contextUsed(message?.usage) || c.contextUsed };
}

function toParts(block: Block, at: number): Part[] {
  switch (block.type) {
    case "text":
      return prose("text", block.text);
    case "thinking":
      return prose("thinking", block.thinking);
    case "tool_use": {
      const { id = "", name = "", input = {} } = block;
      if (name === "Agent") return [toAgent(id, input, at)];
      return [{ type: "tool", id, ...describe(name, input), state: "running" }];
    }
    default:
      return [];
  }
}

// Claude sends thinking without its text unless a setting asks for summaries.
function prose(type: ProsePart["type"], text = ""): Part[] {
  return text.trim() ? [{ type, text }] : [];
}

function toAgent(id: string, input: Input, startedAt: number): AgentPart {
  const { subagent_type = "agent", description = "", prompt = "" } = input;
  return {
    type: "agent",
    id,
    agent: String(subagent_type),
    task: String(description),
    prompt: String(prompt),
    state: "running",
    startedAt,
  };
}

function toolResult(c: Conversation, block: Block, m: ClaudeMessage): Conversation {
  const { type, tool_use_id: id, content } = block;
  if (type !== "tool_result" || !id) return c;
  const returned = (m.tool_use_result ?? {}) as ToolResult;
  const task = returned.backgroundTaskId ?? returned.agentId;
  const background = c.background.some((work) => work.id === task);
  const state = resultState(block, m);
  const patch = returned.structuredPatch?.flatMap((hunk) => hunk.lines ?? []) ?? [];
  return inStep(c, id, (step) => {
    if (background) return { ...step, background };
    // A command killed with Claude is reported as stopped, and then as failed.
    if (state === "failed" && step.state === "interrupted") return step;
    if (step.type === "agent") {
      const refused = state === "failed" || state === "denied";
      const answer = textOf(refused ? content : returned.content);
      return { ...step, state, ...(answer && { output: answer }) };
    }
    return { ...step, state, output: textOf(content), ...(patch.length > 0 && { diff: patch }) };
  });
}

function resultState({ is_error, tool_use_id }: Block, m: ClaudeMessage): StepState {
  const meta = m.tool_result_meta?.find(({ id }) => id === tool_use_id);
  if (meta?.non_execution_kind === "user-rejected") return "interrupted";
  if (meta?.permission_decision?.decision === "reject") return "denied";
  return is_error ? "failed" : "done";
}

function system(c: Conversation, m: ClaudeMessage): Conversation {
  const step = m.tool_use_id ?? "";
  switch (m.subtype) {
    case "status":
      return m.permissionMode ? { ...c, permissionMode: m.permissionMode } : c;
    case "background_tasks_changed": {
      const background = m.tasks?.map(({ task_id: id = "", description: label = "" }) => ({
        id,
        label,
      }));
      return { ...c, background: background ?? [] };
    }
    case "task_started":
      return inAgent(c, step, { agentId: m.task_id });
    case "task_progress":
      return inAgent(c, step, { activity: m.description, ...agentStats(m) });
    case "task_notification": {
      const state = TASK_STATES[m.status ?? ""];
      if (!state) return c;
      const next = inStep(c, step, (step) => ({ ...step, state }));
      // A stopped sub-agent has no answer: its summary only repeats the task.
      const output = state === "interrupted" ? undefined : m.summary;
      return inAgent(next, step, { ...agentStats(m), ...(output && { output }) });
    }
    default:
      return c;
  }
}

function inAgent(c: Conversation, id: string, changes: Partial<AgentPart>): Conversation {
  return inStep(c, id, (step) => (step.type === "agent" ? { ...step, ...changes } : step));
}

function agentStats({ usage }: ClaudeMessage): Pick<AgentPart, "tools" | "durationMs"> {
  return usage ? { tools: usage.tool_uses, durationMs: usage.duration_ms } : {};
}

function toAsk(c: Conversation, { request_id = "", request = {} }: ClaudeMessage): Ask {
  const { tool_name: tool = "", tool_use_id = "", input = {}, agent_id } = request;
  const agentStepId = agent_id && findAgent(c, agent_id)?.id;
  const base = { id: request_id, stepId: tool_use_id, ...(agentStepId && { agentStepId }) };
  if (tool === "ExitPlanMode") return { type: "plan", ...base, plan: String(input.plan ?? "") };
  if (tool === "AskUserQuestion")
    return { type: "questions", ...base, questions: questions(input) };
  const described = describe(tool, input);
  const action = tool === "Bash" ? "command" : described.diff ? "edit" : "other";
  return { type: "approval", ...base, action, ...described };
}

function findAgent(c: Conversation, agentId: string): AgentPart | undefined {
  const agents = c.turns.flatMap((turn) => turn.parts.filter((part) => part.type === "agent"));
  return agents.find((agent) => agent.agentId === agentId);
}

function questions({ questions }: Input): Question[] {
  if (!Array.isArray(questions)) return [];
  return questions.map(({ question = "", multiSelect = false, options = [] }) => ({
    // Claude's questions have no id: it matches answers by their text.
    id: question,
    question,
    multiple: multiSelect,
    options,
  }));
}

/** What a call does, as its step and its approval show it. */
function describe(tool: string, input: Input) {
  const lines = (sign: string, text: unknown) =>
    typeof text === "string" && text
      ? text
          .replace(/\n$/, "")
          .split("\n")
          .map((line) => sign + line)
      : [];
  const diff = [
    ...lines("-", input.old_string),
    ...lines("+", input.new_string),
    ...(tool === "Write" ? lines("+", input.content) : []),
  ];
  return {
    tool: TOOL_NAMES[tool] ?? tool,
    detail: detail(input),
    ...(diff.length > 0 && { diff }),
  };
}

function result(c: Conversation, m: ClaudeMessage): Conversation {
  // Claude counts the cost of the whole conversation, also across a resume.
  const cost = m.total_cost_usd ?? c.cost;
  // After a killed process the total can be lower, and then counts from that turn.
  const turnCost = cost < c.cost ? cost : cost - c.cost;
  const end = turnEnd(m);
  // Without a turn there is only a failure to show, such as a conversation Claude no longer has.
  if (!isRunning(c) && end.type !== "failed") return { ...c, cost };
  return { ...endTurn(c, { end, durationMs: m.duration_ms, cost: turnCost }), cost };
}

function turnEnd(m: ClaudeMessage): TurnEnd {
  if (m.terminal_reason?.startsWith("aborted")) return { type: "stopped" };
  if (m.terminal_reason === "max_turns") return { type: "limit" };
  if (!m.is_error) return { type: "done" };
  return { type: "failed", message: m.result || m.errors?.join("\n") || "Claude gave no reason." };
}

function contextUsed(usage: Usage = {}): number {
  const { input_tokens = 0, cache_creation_input_tokens = 0, cache_read_input_tokens = 0 } = usage;
  return input_tokens + cache_creation_input_tokens + cache_read_input_tokens;
}

/** The input that says best what a call is about, else its first text. */
function detail(input: Input): string {
  const asked = questions(input).map(({ question }) => question);
  const heading = typeof input.plan === "string" ? /^#+ (.+)$/m.exec(input.plan)?.[1] : undefined;
  const texts = [...DETAILS.map((key) => input[key]), ...asked, heading, ...Object.values(input)];
  return String(texts.find((value) => typeof value === "string") ?? "");
}

const DETAILS = ["command", "file_path", "notebook_path", "pattern", "url", "query", "skill"];

const TOOL_NAMES: Partial<Record<string, string>> = {
  ExitPlanMode: "Plan",
  AskUserQuestion: "Question",
};

const TASK_STATES: Partial<Record<string, StepState>> = {
  completed: "done",
  failed: "failed",
  stopped: "interrupted",
};
