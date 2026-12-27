// PROTOTYPE variant A, "Chat": a chat app. The work is inline, an ask takes the composer's place, and
// a report opens in a panel next to the conversation.
import { ClipboardList, FileText, GitCompare, Lightbulb, Plus, Search, X } from "lucide-react";
import { useState } from "react";
import { Button, IconButton } from "#components/button";
import { MessageScrollerItem } from "#components/message-scroller";
import { cn } from "#lib/cn";
import { AdjutantPane, AgentTurn, Choice, Composer, Prose } from "../../patterns";
import { USER_BUBBLE } from "../../patterns/adjutant/turn";
import { type Conversation, type Item, REPORTS, type ReportId, TASKS, type TaskId } from "./data";
import {
  AnsweredAsk,
  Avatar,
  Logo,
  People,
  ProjectChips,
  personOf,
  RawDetail,
  ReportActions,
  STATUS_LABEL,
  StatusIcon,
  ViewTabs,
  WorkLine,
} from "./shared";
import { openAsk, type Proto, peopleOf, projectsOf, statusOf } from "./state";

export function VariantA({ p }: { p: Proto }) {
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-66 shrink-0 flex-col gap-3 border-r bg-sidebar p-3">
        <Logo />
        <Button variant="outline" onClick={() => p.open(null)}>
          <Plus className="size-3.5" /> New conversation
        </Button>
        <ViewTabs p={p} />
        <nav className="-mx-1 flex min-h-0 flex-col gap-4 overflow-y-auto">
          {(["waiting", "working", "finished"] as const).map((status) => {
            const list = p.listed.filter((c) => statusOf(c) === status);
            return (
              list.length > 0 && (
                <div key={status}>
                  <div className="px-2 pb-1 text-xs text-muted-foreground">
                    {STATUS_LABEL[status]}
                  </div>
                  {list.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => p.open(c.id)}
                      className={cn(
                        "flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left hover:bg-accent",
                        c.id === p.current?.id && "bg-accent",
                      )}
                    >
                      <StatusIcon conversation={c} />
                      <span className={cn("min-w-0 flex-1 truncate", c.unread && "font-semibold")}>
                        {c.title}
                      </span>
                      {p.view === "everyone" && <Avatar person={c.owner} className="size-5" />}
                    </button>
                  ))}
                </div>
              )
            );
          })}
        </nav>
      </aside>
      {p.current ? <Chat key={p.current.id} p={p} c={p.current} /> : <New p={p} />}
    </div>
  );
}

const TASK_ICON = { research: Search, review: GitCompare, plan: ClipboardList, explain: Lightbulb };

function New({ p }: { p: Proto }) {
  const [draft, setDraft] = useState("");
  const [task, setTask] = useState<TaskId>();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <h1 className="m-0 text-2xl font-semibold">What do you need?</h1>
      <div className="w-full max-w-160">
        <Composer
          // Remounts to put the caret after a card's text.
          key={task}
          agentName="Claude"
          value={draft}
          onValueChange={setDraft}
          onSend={() => p.start(draft, task)}
        />
      </div>
      <div className="grid w-full max-w-160 grid-cols-2 gap-3">
        {TASKS.map((t) => {
          const Icon = TASK_ICON[t.id];
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setDraft(t.starter);
                setTask(t.id);
              }}
              className="flex cursor-pointer gap-3 rounded-lg border bg-card p-3 text-left hover:border-input hover:bg-accent"
            >
              <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>
                <span className="block font-semibold">{t.name}</span>
                <span className="block text-sm text-muted-foreground">{t.description}</span>
              </span>
            </button>
          );
        })}
      </div>
    </main>
  );
}

function Chat({ p, c }: { p: Proto; c: Conversation }) {
  const [draft, setDraft] = useState("");
  const [report, setReport] = useState<ReportId | null>(null);
  const status = statusOf(c);
  const ask = openAsk(c);
  // A turn is everything the agent did between two messages.
  const rows: { message?: Extract<Item, { type: "message" }>; turn: Item[] }[] = [];
  for (const item of c.items) {
    if (item.type === "message") rows.push({ message: item, turn: [] });
    else rows.at(-1)?.turn.push(item);
  }
  return (
    <>
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-11 shrink-0 items-center gap-3 border-b px-4">
          <span className="truncate font-semibold">{c.title}</span>
          <ProjectChips names={projectsOf(c)} />
          <span className="flex-1" />
          <People ids={peopleOf(c)} />
        </header>
        <AdjutantPane
          input={
            ask ? (
              <div className="flex flex-col gap-2">
                {ask.type === "approval" && (
                  <div className="rounded-lg border px-3 py-2">
                    <p className="m-0 mb-1">{ask.detail}</p>
                    <RawDetail raw={ask.raw} />
                  </div>
                )}
                <Choice
                  key={ask.title}
                  title={ask.title}
                  cancelLabel={ask.type === "approval" ? "don't allow" : "skip"}
                  options={
                    ask.type === "question"
                      ? ask.options
                      : [
                          { label: "Allow" },
                          { label: "Don't allow" },
                          { label: "Say what to do instead…", input: true },
                        ]
                  }
                  onAnswer={(i, text) =>
                    p.answer(
                      c.id,
                      text ??
                        (ask.type === "question"
                          ? (ask.options[i]?.label ?? "")
                          : i === 0
                            ? "Allow"
                            : "Don't allow"),
                    )
                  }
                  onCancel={() =>
                    p.answer(c.id, ask.type === "approval" ? "Don't allow" : "Skipped")
                  }
                />
              </div>
            ) : (
              <Composer
                agentName="Claude"
                value={draft}
                onValueChange={setDraft}
                busy={status === "working"}
                onStop={() => p.stop(c.id)}
                onSend={() => {
                  p.send(c.id, draft);
                  setDraft("");
                }}
              />
            )
          }
        >
          {rows.flatMap(({ message, turn }, i) => {
            const last = i === rows.length - 1;
            const busy = last && status === "working";
            return [
              message && (
                <MessageScrollerItem
                  // biome-ignore lint/suspicious/noArrayIndexKey: rows are only appended
                  key={`m${i}`}
                  className="flex max-w-[80%] flex-col items-end gap-1 self-end"
                >
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {personOf(message.author).name}
                    <Avatar person={message.author} className="size-4 text-[7px]" />
                  </span>
                  <div className={USER_BUBBLE}>{message.text}</div>
                </MessageScrollerItem>
              ),
              (turn.length > 0 || busy) && (
                // biome-ignore lint/suspicious/noArrayIndexKey: rows are only appended
                <AgentTurn key={`t${i}`} kind="claude" running={busy}>
                  {turn.map((item, j) => (
                    <TurnItem
                      // biome-ignore lint/suspicious/noArrayIndexKey: items are only appended
                      key={j}
                      item={item}
                      live={status === "working"}
                      onReport={setReport}
                    />
                  ))}
                </AgentTurn>
              ),
            ];
          })}
        </AdjutantPane>
      </main>
      {report && (
        <aside className="flex w-[48%] shrink-0 flex-col border-l">
          <header className="flex h-11 shrink-0 items-center gap-2 border-b px-4">
            <FileText className="size-3.5 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{REPORTS[report].title}</span>
            <ReportActions report={report} />
            <IconButton label="Close" onClick={() => setReport(null)}>
              <X />
            </IconButton>
          </header>
          <div className="overflow-y-auto p-8">
            <Prose variant="document">{REPORTS[report].body}</Prose>
          </div>
        </aside>
      )}
    </>
  );
}

function TurnItem({
  item,
  live,
  onReport,
}: {
  item: Item;
  live: boolean;
  onReport: (id: ReportId) => void;
}) {
  switch (item.type) {
    case "say":
      return (
        <Prose>
          <p>{item.text}</p>
        </Prose>
      );
    case "work":
      return <WorkLine work={item} live={live} />;
    case "projects":
      return (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          Added <ProjectChips names={item.names} />
        </div>
      );
    case "question":
    case "approval":
      return item.answer ? <AnsweredAsk ask={item} /> : null;
    case "report":
      return (
        <button
          type="button"
          onClick={() => onReport(item.report)}
          className="flex cursor-pointer items-center gap-3 rounded-lg border bg-card p-3 text-left hover:border-input hover:bg-accent"
        >
          <FileText className="size-5 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{REPORTS[item.report].title}</span>
            <span className="block text-sm text-muted-foreground">
              {REPORTS[item.report].summary}
            </span>
          </span>
          <span className="text-sm text-primary">Open</span>
        </button>
      );
    default:
      return null;
  }
}
