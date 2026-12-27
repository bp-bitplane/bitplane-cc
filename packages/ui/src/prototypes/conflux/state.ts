// PROTOTYPE: an in-memory fake agent. One item or step per tick; it waits at questions and approvals.
import { useEffect, useState } from "react";
import {
  type Ask,
  type Conversation,
  type Item,
  type ReportId,
  scriptFor,
  seedConversations,
  type TaskId,
  type Work,
} from "./data";

export type Status = "waiting" | "working" | "finished";
export type Scene = "new" | "working" | "question" | "approval" | "report";
export type View = "mine" | "everyone";

const SCENE_CONVERSATION: Record<Scene, string | null> = {
  new: null,
  working: "december",
  question: "emails",
  approval: "refunds",
  report: "checkout",
};

export const isRunning = (item: Item): item is Work =>
  item.type === "work" && item.shown < item.steps.length;
export const openAsk = (c: Conversation) =>
  c.items.find(
    (i): i is Ask => (i.type === "question" || i.type === "approval") && i.answer === undefined,
  );
export const reportOf = (c: Conversation): ReportId | undefined =>
  c.items.findLast((i) => i.type === "report")?.report;
export const projectsOf = (c: Conversation) => [
  ...new Set(c.items.flatMap((i) => (i.type === "projects" ? i.names : []))),
];
export const peopleOf = (c: Conversation) => [
  ...new Set([c.owner, ...c.items.flatMap((i) => (i.type === "message" ? i.author : []))]),
];

export function statusOf(c: Conversation): Status {
  if (openAsk(c)) return "waiting";
  if (!c.stopped && (c.script.length > 0 || c.items.some(isRunning))) return "working";
  return "finished";
}

function tick(c: Conversation, current: boolean): Conversation {
  if (statusOf(c) !== "working") return c;
  const running = c.items.find(isRunning);
  const next = running
    ? {
        ...c,
        items: c.items.map((i) => (i === running ? { ...running, shown: running.shown + 1 } : i)),
      }
    : { ...c, items: [...c.items, ...c.script.slice(0, 1)], script: c.script.slice(1) };
  return !current && statusOf(next) === "finished" ? { ...next, unread: true } : next;
}

export function useProto(initialScene: Scene) {
  const [conversations, setConversations] = useState(seedConversations);
  const [currentId, setCurrentId] = useState(SCENE_CONVERSATION[initialScene]);
  const [scene, setScene] = useState<Scene | null>(initialScene);
  const [view, setView] = useState<View>("mine");
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(
      () => setConversations((all) => all.map((c) => tick(c, c.id === currentId))),
      1500,
    );
    return () => clearInterval(timer);
  }, [paused, currentId]);

  const change = (id: string, fn: (c: Conversation) => Conversation) =>
    setConversations((all) => all.map((c) => (c.id === id ? fn(c) : c)));
  const show = (id: string | null) => {
    setCurrentId(id);
    if (id) change(id, (c) => ({ ...c, unread: false }));
  };

  return {
    conversations,
    current: conversations.find((c) => c.id === currentId),
    listed: conversations.filter((c) => view === "everyone" || c.owner === "you"),
    view,
    setView,
    scene,
    paused,
    setPaused,
    open: (id: string | null) => {
      setScene(id ? null : "new");
      show(id);
    },
    /** Shows a state, with its conversation as it was at the start. */
    jump: (to: Scene) => {
      const id = SCENE_CONVERSATION[to];
      const fresh = seedConversations().find((c) => c.id === id);
      if (id && fresh) change(id, () => fresh);
      setScene(to);
      show(id);
    },
    start: (text: string, task?: TaskId) => {
      const id = `new-${Date.now()}`;
      const title = text.replace(/^\/\S+\s*/, "").split("\n")[0] ?? text;
      setConversations((all) => [
        {
          id,
          title: title.length > 48 ? `${title.slice(0, 47)}…` : title || "New conversation",
          owner: "you",
          when: "now",
          items: [{ type: "message", author: "you", text }],
          script: scriptFor(task),
        },
        ...all,
      ]);
      setScene(null);
      setCurrentId(id);
    },
    send: (id: string, text: string) =>
      change(id, (c) => ({
        ...c,
        stopped: false,
        items: [...c.items, { type: "message", author: "you", text }],
        script:
          statusOf(c) === "finished" && c.script.length === 0
            ? [
                {
                  type: "work",
                  doing: "Checking",
                  done: "Checked 3 files",
                  shown: 0,
                  steps: [
                    { verb: "Read", target: "the report again" },
                    { verb: "Read", target: "2 more files" },
                    { verb: "Compared", target: "both" },
                  ],
                },
                { type: "say", text: "Good point. It doesn't change the result." },
              ]
            : c.script,
      })),
    answer: (id: string, text: string) =>
      change(id, (c) => {
        const ask = openAsk(c);
        return {
          ...c,
          items: c.items.map((i) => (i === ask ? { ...ask, answer: { by: "you", text } } : i)),
        };
      }),
    stop: (id: string) => change(id, (c) => ({ ...c, stopped: true })),
  };
}

export type Proto = ReturnType<typeof useProto>;
