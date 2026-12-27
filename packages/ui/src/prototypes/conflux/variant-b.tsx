// PROTOTYPE variant B, "Desk": the result has the main area, and the chat is a side column. The main
// area shows what matters now: the ask, the work in progress or the report. New is a form per task.
import { Check, CircleDashed, FileText, Hand, ListChecks, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "#components/button";
import { cn } from "#lib/cn";
import { Composer, Prose } from "../../patterns";
import { type Conversation, type Item, REPORTS, TASKS } from "./data";
import {
  AnsweredAsk,
  AskButtons,
  Avatar,
  Logo,
  ProjectChips,
  personOf,
  RawDetail,
  ReportActions,
  StatusIcon,
  ViewTabs,
  WorkSteps,
} from "./shared";
import { isRunning, openAsk, type Proto, projectsOf, reportOf, statusOf } from "./state";

/** The second line of a row: what the conversation is at. */
function nowOf(c: Conversation): string {
  const ask = openAsk(c);
  if (ask) return ask.title;
  const running = c.items.find(isRunning);
  if (statusOf(c) === "working") return running ? `${running.doing}…` : "Working…";
  const report = reportOf(c);
  return report ? REPORTS[report].summary : c.stopped ? "Stopped" : "Answered";
}

export function VariantB({ p }: { p: Proto }) {
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-76 shrink-0 flex-col border-r bg-sidebar">
        <div className="flex h-12 items-center justify-between px-4">
          <Logo />
          <Button variant="primary" size="sm" onClick={() => p.open(null)}>
            <Plus className="size-3" /> New
          </Button>
        </div>
        <ViewTabs p={p} className="mx-4 mb-3" />
        <nav className="min-h-0 overflow-y-auto border-t">
          {p.listed.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => p.open(c.id)}
              className={cn(
                "flex w-full cursor-pointer gap-2.5 border-b px-4 py-2.5 text-left hover:bg-accent",
                c.id === p.current?.id && "bg-accent",
              )}
            >
              <StatusIcon conversation={c} className="mt-0.5" />
              <span className="min-w-0 flex-1">
                <span className="flex gap-2">
                  <span className={cn("min-w-0 flex-1 truncate", c.unread && "font-semibold")}>
                    {c.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{c.when}</span>
                </span>
                <span
                  className={cn(
                    "line-clamp-2 text-sm text-muted-foreground",
                    openAsk(c) && "text-warning",
                  )}
                >
                  {p.view === "everyone" && c.owner !== "you" && `${personOf(c.owner).name}: `}
                  {nowOf(c)}
                </span>
              </span>
            </button>
          ))}
        </nav>
      </aside>
      {p.current ? <Desk key={p.current.id} p={p} c={p.current} /> : <New p={p} />}
    </div>
  );
}

function New({ p }: { p: Proto }) {
  const [index, setIndex] = useState(0);
  const [values, setValues] = useState<Record<string, string>>({});
  const task = TASKS[index];
  if (!task) return null;
  const text = task.fields
    .map((f) => values[f.label]?.trim())
    .filter(Boolean)
    .join("\n");
  const field =
    "w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus:border-primary";
  return (
    <main className="flex flex-1 justify-center overflow-y-auto p-10">
      <div className="flex w-full max-w-200 gap-10">
        <div className="flex w-64 shrink-0 flex-col gap-1">
          <h1 className="m-0 mb-3 text-xl font-semibold">New task</h1>
          {TASKS.map((t, i) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              className={cn(
                "cursor-pointer rounded-md px-3 py-2 text-left hover:bg-accent",
                i === index && "bg-primary-soft",
              )}
            >
              <span className="block font-semibold">{t.name}</span>
              <span className="block text-sm text-muted-foreground">{t.description}</span>
            </button>
          ))}
        </div>
        <form
          className="flex flex-1 flex-col gap-5 pt-10"
          onSubmit={(e) => {
            e.preventDefault();
            if (text) p.start(text, task.id);
          }}
        >
          {task.fields.map((f) => {
            const props = {
              value: values[f.label] ?? "",
              placeholder: f.placeholder,
              onChange: (e: { target: { value: string } }) =>
                setValues({ ...values, [f.label]: e.target.value }),
              className: field,
            };
            return (
              // biome-ignore lint/a11y/noLabelWithoutControl: the field is inside it
              <label key={f.label} className="flex flex-col gap-1.5">
                {f.label}
                {f.long ? <textarea rows={4} {...props} /> : <input {...props} />}
              </label>
            );
          })}
          <div>
            <Button type="submit" variant="primary" disabled={!text}>
              Start
            </Button>
          </div>
        </form>
      </div>
    </main>
  );
}

type Tab = "ask" | "work" | "report";

function Desk({ p, c }: { p: Proto; c: Conversation }) {
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState<Tab | null>(null);
  const ask = openAsk(c);
  const report = reportOf(c);
  const fallback: Tab = ask ? "ask" : report ? "report" : "work";
  // A picked tab holds only while there is something in it.
  const tab =
    (picked === "ask" && !ask) || (picked === "report" && !report)
      ? fallback
      : (picked ?? fallback);
  const talk = c.items.filter((i) => i.type === "message" || i.type === "say");
  const tabButton = (key: Tab, icon: ReactNode, label: string) => (
    <button
      type="button"
      aria-pressed={tab === key}
      onClick={() => setPicked(key)}
      className={cn(
        "flex h-full cursor-pointer items-center gap-1.5 border-b-2 border-transparent text-muted-foreground hover:text-foreground [&_svg]:size-3.5",
        tab === key && "border-primary text-foreground",
      )}
    >
      {icon} {label}
    </button>
  );
  return (
    <>
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-5 border-b px-6">
          {ask && tabButton("ask", <Hand className="text-warning" />, "Needs an answer")}
          {report && tabButton("report", <FileText />, "Report")}
          {tabButton("work", <ListChecks />, "Work")}
          <span className="flex-1" />
          {tab === "report" && report && <ReportActions report={report} />}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-180 p-10">
            {tab === "ask" && ask && (
              <section className="flex flex-col gap-5">
                <h1 className="m-0 text-2xl font-semibold">{ask.title}</h1>
                {ask.type === "approval" ? (
                  <>
                    <p className="m-0 text-lg">{ask.detail}</p>
                    {report && (
                      <div className="max-h-60 overflow-y-auto rounded-lg border p-5">
                        <Prose>{REPORTS[report].body}</Prose>
                      </div>
                    )}
                    <RawDetail raw={ask.raw} />
                  </>
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-muted-foreground">
                    {ask.options.map(
                      (o) =>
                        o.description && (
                          <li key={o.label}>
                            <strong className="text-foreground">{o.label}:</strong> {o.description}
                          </li>
                        ),
                    )}
                  </ul>
                )}
                <AskButtons key={ask.title} ask={ask} onAnswer={(text) => p.answer(c.id, text)} />
              </section>
            )}
            {tab === "report" && report && <Prose variant="document">{REPORTS[report].body}</Prose>}
            {tab === "work" && <WorkLog c={c} />}
          </div>
        </div>
      </main>
      <aside className="flex w-90 shrink-0 flex-col border-l bg-sidebar">
        <header className="flex h-12 shrink-0 items-center border-b px-4 font-semibold">
          <span className="truncate">{c.title}</span>
        </header>
        <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
          <div className="flex flex-col gap-4 p-4">
            {talk.map((item, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: items are only appended
              <Talk key={i} item={item} />
            ))}
            {ask && (
              <p className="m-0 flex items-center gap-2 text-sm text-warning">
                <Hand className="size-3.5" aria-hidden /> Waiting for an answer
              </p>
            )}
          </div>
        </div>
        <div className="p-3">
          <Composer
            agentName="Claude"
            value={draft}
            onValueChange={setDraft}
            busy={statusOf(c) === "working"}
            onStop={() => p.stop(c.id)}
            onSend={() => {
              p.send(c.id, draft);
              setDraft("");
              setPicked(null);
            }}
          />
        </div>
      </aside>
    </>
  );
}

function Talk({ item }: { item: Item }) {
  if (item.type === "message")
    return (
      <div className="flex gap-2">
        <Avatar person={item.author} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{personOf(item.author).name}</div>
          <div className="break-words whitespace-pre-wrap">{item.text}</div>
        </div>
      </div>
    );
  if (item.type === "say")
    return <div className="border-l-2 border-brand-claude pl-3">{item.text}</div>;
  return null;
}

/** The whole run as a checklist; the running group is open. */
function WorkLog({ c }: { c: Conversation }) {
  const live = statusOf(c) === "working";
  const [open, setOpen] = useState<number[]>([]);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <h1 className="m-0 text-xl font-semibold">{live ? "Working on it" : "What was done"}</h1>
        <ProjectChips names={projectsOf(c)} />
      </div>
      <ol className="m-0 flex list-none flex-col gap-4 p-0">
        {c.items.map((item, i) => {
          if (item.type === "work") {
            const running = live && isRunning(item);
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: items are only appended
              <li key={i} className="flex gap-3">
                {running ? (
                  <CircleDashed className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
                ) : (
                  <Check className="mt-0.5 size-4 shrink-0 text-success" />
                )}
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    className="cursor-pointer text-left text-lg hover:text-primary"
                    onClick={() =>
                      setOpen(open.includes(i) ? open.filter((o) => o !== i) : [...open, i])
                    }
                  >
                    {running ? `${item.doing}…` : item.done}
                  </button>
                  {(running || open.includes(i)) && (
                    <WorkSteps work={item} live={live} className="mt-2" />
                  )}
                </div>
              </li>
            );
          }
          if ((item.type === "question" || item.type === "approval") && item.answer)
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: items are only appended
              <li key={i} className="pl-7">
                <AnsweredAsk ask={item} />
              </li>
            );
          return null;
        })}
      </ol>
    </section>
  );
}
