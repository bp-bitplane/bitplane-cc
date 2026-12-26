import type { LoadedConversation } from "../state/Conversations";
import { adjutantSession } from "../test/daemonData";
import {
  type Composing,
  enqueue,
  lost,
  NOTHING,
  nextStep,
  refused,
  sent,
  settingsOf,
  startSending,
  submit,
  takeBack,
  takeBackQueue,
  unqueue,
  write,
} from "./composing";
import { EMPTY_CONVERSATION, type TurnEnd } from "./conversation";

const idle = adjutantSession("s1", 1, "feat");
const busy = { ...idle, state: "busy" as const };
const loaded = (...ends: (TurnEnd["type"] | undefined)[]): LoadedConversation => ({
  current: true,
  connection: 1,
  conversation: {
    ...EMPTY_CONVERSATION,
    turns: ends.map((type, i) => ({
      id: `t${i + 1}`,
      parts: [],
      ...(type && { end: { type, message: "" } as TurnEnd }),
    })),
  },
});
const draft = (text: string) => write(NOTHING, text);
const queued = (...texts: string[]) =>
  texts.reduce((c: Composing, text) => enqueue(c, { id: text, text }, true), NOTHING);

it("sends a message at once while nothing runs, whatever became of the last turn", () => {
  const c = submit(draft(" Hi "), "m1", false);
  expect(c.draft).toBe("");
  for (const conversation of [loaded(), loaded("done"), loaded("stopped"), loaded("failed")])
    expect(nextStep(c, idle, conversation)).toMatchObject({
      type: "send",
      message: { text: "Hi" },
    });
});

it("sends nothing for an empty draft", () => {
  expect(submit(draft("  "), "m1", false).queue).toEqual([]);
});

it("keeps a message written during a turn until the session is idle again", () => {
  const c = queued("Next");
  expect(nextStep(c, busy, loaded(undefined))).toEqual({ type: "wait" });
  // The turn's last record is there, but the daemon isn't done with it.
  expect(nextStep(c, busy, loaded("done"))).toEqual({ type: "wait" });
  expect(nextStep(c, idle, loaded("done"))).toMatchObject({ type: "send" });
});

it.each(["stopped", "cut", "failed", "limit"] as const)(
  "gives the queue back when the turn ends as %s, whichever client ended it",
  (end) => {
    const c = { ...queued("One", "Two"), draft: "Three" };
    expect(nextStep(c, idle, loaded(end))).toEqual({ type: "return" });
    expect(takeBack(c)).toMatchObject({ queue: [], draft: "One\n\nTwo\n\nThree" });
  },
);

it("sends the queue one message a turn", () => {
  const [first] = queued("One", "Two").queue;
  if (!first) throw new Error("nothing is queued");
  const c = startSending(queued("One", "Two"), first);
  expect(c.queue.map(({ text }) => text)).toEqual(["Two"]);
  expect(nextStep(c, idle, loaded("done"))).toEqual({ type: "wait" });
  const arrived = loaded("done", undefined);
  const turns = arrived.conversation.turns.map((t, i) => (i === 1 ? { ...t, id: "One" } : t));
  const conversation = { ...arrived.conversation, turns };
  expect(nextStep(c, busy, { ...arrived, conversation })).toEqual({ type: "sent" });
  expect(nextStep(sent(c), busy, { ...arrived, conversation })).toEqual({ type: "wait" });
});

it("waits while the conversation isn't up to date", () => {
  expect(nextStep(queued("One"), idle, undefined)).toEqual({ type: "wait" });
  expect(nextStep(queued("One"), idle, { ...loaded("done"), current: false })).toEqual({
    type: "wait",
  });
});

it("tries a message again that another client's turn got ahead of, once the session changes", () => {
  const [message] = submit(draft("Hi"), "m1", false).queue;
  if (!message) throw new Error("nothing is queued");
  const c = refused(startSending(NOTHING, message), "m1", idle);
  expect(nextStep(c, idle, loaded("done"))).toEqual({ type: "wait" });
  expect(nextStep(c, { ...idle }, loaded("done"))).toMatchObject({ type: "send" });
});

it("doesn't send a message twice whose answer was lost with the connection", () => {
  const [message] = submit(draft("Hi"), "t1", false).queue;
  if (!message) throw new Error("nothing is queued");
  const c = lost(startSending(NOTHING, message), "t1", 1);
  const again = { ...loaded(), connection: 2 };
  expect(nextStep(c, idle, { ...loaded(), current: false })).toEqual({ type: "wait" });
  expect(nextStep(c, idle, loaded(undefined))).toEqual({ type: "sent" });
  // The old connection never had the message, but may not know yet that it broke.
  expect(nextStep(c, idle, loaded())).toEqual({ type: "wait" });
  expect(nextStep(c, idle, again)).toEqual({ type: "return" });
  expect(takeBack(c).draft).toBe("Hi");
});

it("puts what waits back in the draft on a stop, but not what was sent", () => {
  const c = { ...queued("One"), sending: { id: "m0", text: "Sent", waited: false, picked: {} } };
  expect(takeBackQueue(c)).toMatchObject({ draft: "One", queue: [], sending: { id: "m0" } });
});

it("takes one message out of the queue, to edit or to drop it", () => {
  expect(unqueue(queued("One", "Two"), "One", true)).toMatchObject({ draft: "One" });
  expect(unqueue(queued("One", "Two"), "One", false)).toMatchObject({ draft: "" });
});

it("keeps what was picked while a message was on its way", () => {
  const [message] = submit(draft("Hi"), "m1", false).queue;
  if (!message) throw new Error("nothing is queued");
  const c = startSending({ ...NOTHING, picked: { model: "haiku" } }, message);
  expect(sent(c).picked).toEqual({});
  expect(sent({ ...c, picked: { model: "opus" } }).picked).toEqual({ model: "opus" });
});

it("sends the session's settings with the picked ones on top", () => {
  const session = { model: "haiku", effort: "low", permissionMode: "plan" };
  expect(settingsOf({}, session)).toEqual({ model: "haiku", effort: "low" });
  expect(settingsOf({ model: null, effort: "high" }, session)).toEqual({ effort: "high" });
  expect(settingsOf({ permissionMode: "auto" }, {})).toEqual({ permissionMode: "auto" });
});
