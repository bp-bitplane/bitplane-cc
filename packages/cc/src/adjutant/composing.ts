import type { AdjutantSession, AdjutantSettings } from "../clients/adjutant";
import type { LoadedConversation } from "../state/Conversations";
import { isRunning } from "./conversation";

/** What the user is about to say in an Adjutant tab. Only this client has it. */
export interface Composing {
  readonly draft: string;
  /** Written during a turn, to send when it ends. */
  readonly queue: readonly Queued[];
  /** Handed to the daemon, until the conversation has it. */
  readonly sending?: Sending;
  /** Settings picked for the next message; the rest are the session's. */
  readonly picked: Picked;
  /** Why the last message wasn't sent. */
  readonly problem?: Problem;
}

export interface Queued {
  readonly id: string;
  readonly text: string;
  /** It was written during a turn, so how that ends decides whether it is still sent. */
  readonly waited: boolean;
  /** The daemon refused it because of a turn, while the session was this. */
  readonly refused?: AdjutantSession;
}

export interface Sending extends Queued {
  /** What was picked for it. */
  readonly picked: Picked;
  /** The connection broke before the daemon's answer, so it may have arrived. It was this one. */
  readonly lostOn?: number;
}

export interface Problem {
  readonly code: string;
  readonly message: string;
}

/** `null` is the agent's own default. */
export interface Picked {
  readonly model?: string | null;
  readonly effort?: string | null;
  readonly permissionMode?: string;
}

export const NOTHING: Composing = { draft: "", queue: [], picked: {} };

export type Step =
  | { readonly type: "wait" }
  | { readonly type: "send"; readonly message: Queued }
  /** What was sent has arrived. */
  | { readonly type: "sent" }
  /** The messages go back to the draft. */
  | { readonly type: "return" };

/** What to do next with the messages that aren't in the conversation yet. */
export function nextStep(
  { queue, sending }: Composing,
  session: AdjutantSession,
  loaded: LoadedConversation | undefined,
): Step {
  if (!loaded?.current) return WAIT;
  const { conversation } = loaded;
  if (sending) {
    if (conversation.turns.some(({ id }) => id === sending.id)) return { type: "sent" };
    // Only a conversation loaded again since can tell.
    const missing = sending.lostOn !== undefined && sending.lostOn !== loaded.connection;
    return missing ? { type: "return" } : WAIT;
  }
  const [message] = queue;
  if (!message || message.refused === session) return WAIT;
  // The last record of a turn comes before the session is idle again.
  if (isRunning(conversation) || session.state === "busy") return WAIT;
  const end = conversation.turns.at(-1)?.end;
  if (message.waited && end && end.type !== "done") return { type: "return" };
  return { type: "send", message };
}

/** The draft becomes a message, which is sent at once unless something is going on. */
export function submit(c: Composing, id: string, running: boolean): Composing {
  const text = c.draft.trim();
  return text ? enqueue({ ...c, draft: "" }, { id, text }, running) : c;
}

export function enqueue(
  { problem: _, ...c }: Composing,
  message: Pick<Queued, "id" | "text">,
  running: boolean,
): Composing {
  const waited = running || c.sending !== undefined || c.queue.length > 0;
  return { ...c, queue: [...c.queue, { ...message, waited }] };
}

export function startSending(c: Composing, message: Queued): Composing {
  return {
    ...c,
    sending: { ...message, picked: c.picked },
    queue: c.queue.filter(({ id }) => id !== message.id),
  };
}

/** The session has the settings now that its message was taken. */
export function sent({ sending, ...c }: Composing): Composing {
  return sending?.picked === c.picked ? { ...c, picked: {} } : c;
}

/** A turn had started meanwhile: the message waits for its end after all. */
export function refused(
  { sending, ...c }: Composing,
  id: string,
  session: AdjutantSession,
): Composing {
  if (sending?.id !== id) return sending ? { ...c, sending } : c;
  const { id: _, text } = sending;
  return { ...c, queue: [{ id, text, waited: true, refused: session }, ...c.queue] };
}

/** The daemon's answer to the message was lost with the connection. */
export function lost(c: Composing, id: string, connection: number): Composing {
  return c.sending?.id === id ? { ...c, sending: { ...c.sending, lostOn: connection } } : c;
}

/** Puts every message that isn't in the conversation before the draft. */
export function takeBack({ sending, ...c }: Composing, problem?: Problem): Composing {
  const texts = [...(sending ? [sending] : []), ...c.queue].map(({ text }) => text);
  return { ...c, queue: [], draft: before(texts, c.draft), ...(problem && { problem }) };
}

/** Stop: what waits goes back to the draft, or it would start the next turn at once. */
export function takeBackQueue(c: Composing): Composing {
  const texts = c.queue.map(({ text }) => text);
  return { ...c, queue: [], draft: before(texts, c.draft) };
}

/** Takes one message that waits out of the queue, back to the draft when `edit`. */
export function unqueue(c: Composing, id: string, edit: boolean): Composing {
  const message = c.queue.find((queued) => queued.id === id);
  if (!message) return c;
  const queue = c.queue.filter((queued) => queued !== message);
  return { ...c, queue, draft: edit ? before([message.text], c.draft) : c.draft };
}

export function write({ problem: _, ...c }: Composing, draft: string): Composing {
  return { ...c, draft };
}

/** What a message is sent with. Without a permission mode, the session keeps its own. */
export function settingsOf(picked: Picked, session: AdjutantSettings): AdjutantSettings {
  const model = picked.model === undefined ? session.model : picked.model;
  const effort = picked.effort === undefined ? session.effort : picked.effort;
  return {
    ...(model != null && { model }),
    ...(effort != null && { effort }),
    ...(picked.permissionMode !== undefined && { permissionMode: picked.permissionMode }),
  };
}

const before = (texts: string[], draft: string) => [...texts, draft].filter(Boolean).join("\n\n");

const WAIT: Step = { type: "wait" };
