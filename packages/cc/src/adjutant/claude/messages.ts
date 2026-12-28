/**
 * The parts of Claude Code's stream-json messages that the reducer reads. Everything is optional:
 * the format is only partly documented, and another version may leave a field out.
 */
export interface ClaudeMessage {
  readonly type?: string;
  readonly subtype?: string;
  /** Set on a sub-agent's own messages. */
  readonly parent_tool_use_id?: string | null;
  /** Set when Claude takes up a user's message, whose id is then the `uuid`. */
  readonly isReplay?: boolean;
  readonly uuid?: string;
  readonly message?: {
    readonly model?: string;
    readonly content?: unknown;
    readonly usage?: Usage;
  };
  readonly event?: { readonly delta?: { readonly text?: string; readonly thinking?: string } };
  /** What a tool returned, in the tool's own shape. */
  readonly tool_use_result?: unknown;
  readonly tool_result_meta?: readonly ResultMeta[];
  readonly request_id?: string;
  readonly request?: {
    readonly subtype?: string;
    readonly tool_name?: string;
    readonly tool_use_id?: string;
    readonly input?: Input;
    readonly agent_id?: string;
  };
  readonly tasks?: readonly { readonly task_id?: string; readonly description?: string }[];
  readonly task_id?: string;
  readonly tool_use_id?: string;
  readonly description?: string;
  readonly status?: string | null;
  readonly summary?: string;
  readonly usage?: { readonly tool_uses?: number; readonly duration_ms?: number };
  readonly permissionMode?: string;
  readonly is_api_error_message?: boolean;
  readonly is_error?: boolean;
  readonly terminal_reason?: string;
  readonly result?: string;
  readonly errors?: readonly string[];
  readonly duration_ms?: number;
  readonly total_cost_usd?: number;
}

export interface ResultMeta {
  readonly id?: string;
  readonly non_execution_kind?: string;
  readonly permission_decision?: { readonly decision?: string };
}

export interface ToolResult {
  /** Set when a command goes on in the background. */
  readonly backgroundTaskId?: string;
  /** Set on every sub-agent's result, in the background or not. */
  readonly agentId?: string;
  /** A sub-agent's answer, without the notes to Claude around it. */
  readonly content?: unknown;
  readonly structuredPatch?: readonly { readonly lines?: readonly string[] }[];
}

export interface Usage {
  readonly input_tokens?: number;
  readonly cache_creation_input_tokens?: number;
  readonly cache_read_input_tokens?: number;
}

export interface Block {
  readonly type?: string;
  readonly text?: string;
  readonly thinking?: string;
  readonly id?: string;
  readonly name?: string;
  readonly input?: Input;
  readonly tool_use_id?: string;
  readonly content?: unknown;
  readonly is_error?: boolean;
}

export type Input = Readonly<Record<string, unknown>>;

/** A message's content blocks; none when it is plain text. */
export function blocks(content: unknown): Block[] {
  return Array.isArray(content)
    ? content.filter((block) => typeof block === "object" && block)
    : [];
}

/** The text of a content that is either plain text or blocks. */
export function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  return blocks(content)
    .map((block) => block.text ?? "")
    .join("\n");
}
