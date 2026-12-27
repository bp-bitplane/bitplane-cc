// PROTOTYPE variant C, "Team list", the chosen direction, iteration 2: no sidebar. Home is A's new
// conversation input over a list of conversations. A conversation is cc's Adjutant UI, next to a side
// panel with facts about it. Its results open in a modal.
import {
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  Folder,
  GitCompare,
  Lightbulb,
  Search,
  X,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button, IconButton } from "#components/button";
import { Dialog, DialogContent, DialogTitle } from "#components/dialog";
import { MessageScrollerItem } from "#components/message-scroller";
import { cn } from "#lib/cn";
import {
  AdjutantPane,
  AgentTurn,
  Choice,
  Composer,
  ComposerSettings,
  ContextMeter,
  Prose,
  StepOutput,
  Steps,
  ToolStep,
  TurnStopped,
} from "../../patterns";
import { USER_BUBBLE } from "../../patterns/adjutant/turn";
import {
  type Ask,
  type Conversation,
  type Item,
  PROJECT_PATHS,
  REPORTS,
  type ReportId,
  TASKS,
  type TaskId,
} from "./data";
import {
  AnsweredAsk,
  Avatar,
  Logo,
  People,
  ProjectChips,
  personOf,
  ReportActions,
  STATUS_LABEL,
  StatusIcon,
  ViewTabs,
} from "./shared";
import { isRunning, openAsk, type Proto, peopleOf, projectsOf, reportOf, statusOf } from "./state";

export function VariantC({ p }: { p: Proto }) {
  const [model, setModel] = useState("Opus 5.6");
  const [effort, setEffort] = useState("High");
  const controls = (
    <ComposerSettings
      settings={[
        { label: "Model", value: model, options: MODELS, onChange: setModel },
        { label: "Reasoning", value: effort, options: EFFORTS, onChange: setEffort },
      ]}
    />
  );
  return p.current ? (
    <Thread key={p.current.id} p={p} c={p.current} controls={controls} />
  ) : (
    <Home p={p} controls={controls} />
  );
}

const MODELS = ["Opus 5.6", "Sonnet 5.6", "Haiku 5.5", "Fable 5.2"];
const EFFORTS = ["Low", "Medium", "High", "Max"];
const TASK_ICON = { research: Search, review: GitCompare, plan: ClipboardList, explain: Lightbulb };

function Home({ p, controls }: { p: Proto; controls: ReactNode }) {
  const [draft, setDraft] = useState("");
  const [task, setTask] = useState<TaskId>();
  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <header className="flex h-12 shrink-0 items-center justify-between px-8">
        <Logo />
        <Avatar person="you" />
      </header>
      <div className="mx-auto flex w-full max-w-180 flex-col gap-6 px-6 pt-14 pb-12">
        <h1 className="m-0 text-center text-2xl font-semibold">What do you need?</h1>
        <Composer
          // Remounts to put the caret after a card's text.
          key={task}
          agentName="Claude"
          value={draft}
          onValueChange={setDraft}
          onSend={() => p.start(draft, task)}
          controls={controls}
        />
        <div className="grid grid-cols-2 gap-3">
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
      </div>
      <section className="mx-auto flex w-full max-w-180 flex-col gap-3 px-6 pb-10">
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-base font-semibold">Conversations</h2>
          <ViewTabs p={p} className="w-52" />
        </div>
        <div className="divide-y overflow-hidden rounded-lg border bg-card">
          {(["waiting", "working", "finished"] as const).flatMap((status) =>
            p.listed
              .filter((c) => statusOf(c) === status)
              .map((c) => <Row key={c.id} c={c} onOpen={() => p.open(c.id)} />),
          )}
        </div>
      </section>
    </main>
  );
}

function Row({ c, onOpen }: { c: Conversation; onOpen: () => void }) {
  const ask = openAsk(c);
  const report = reportOf(c);
  const running = c.items.find(isRunning);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left hover:bg-accent"
    >
      <StatusIcon conversation={c} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate", c.unread && "font-semibold")}>{c.title}</span>
        <span
          className={cn("block truncate text-sm", ask ? "text-warning" : "text-muted-foreground")}
        >
          {ask?.title ??
            (statusOf(c) === "working"
              ? `${running?.doing ?? "Working"}…`
              : report
                ? REPORTS[report].summary
                : "Answered")}
        </span>
      </span>
      <People ids={peopleOf(c)} />
      <span className="w-14 shrink-0 text-right text-xs text-muted-foreground">{c.when}</span>
    </button>
  );
}

function Thread({ p, c, controls }: { p: Proto; c: Conversation; controls: ReactNode }) {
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
    <div className="flex min-h-0 flex-1 flex-col">
      {/* The middle column is the chat's; it moves right rather than under the button. */}
      <header className="grid h-12 shrink-0 grid-cols-[1fr_minmax(0,--spacing(180))_1fr] items-center border-b pr-72">
        <Button className="ml-3 justify-self-start" onClick={() => p.open(null)}>
          <ArrowLeft className="size-3.5" /> All conversations
        </Button>
        <span className="truncate px-6 text-lg font-semibold">{c.title}</span>
      </header>
      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <AdjutantPane
            input={
              ask ? (
                <AskChoice key={ask.title} ask={ask} onAnswer={(text) => p.answer(c.id, text)} />
              ) : (
                <Composer
                  agentName="Claude"
                  value={draft}
                  onValueChange={setDraft}
                  busy={status === "working"}
                  controls={controls}
                  status={<ContextMeter used={contextOf(c.items)} size={200_000} />}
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
              const stopped = last && c.stopped;
              return [
                message && (
                  <MessageScrollerItem
                    // biome-ignore lint/suspicious/noArrayIndexKey: rows are only appended
                    key={`m${i}`}
                    scrollAnchor
                    className="flex max-w-[80%] flex-col items-end gap-1 self-end"
                  >
                    <span className="mr-10 text-xs text-muted-foreground">
                      {personOf(message.author).name}
                    </span>
                    <div className="flex gap-3">
                      <div className={cn(USER_BUBBLE, "min-w-0 select-text")}>{message.text}</div>
                      {/* AgentTurn's icon on the other side, level with the first line. */}
                      <Avatar person={message.author} className="mt-1 size-7 text-xs" />
                    </div>
                  </MessageScrollerItem>
                ),
                (turn.length > 0 || busy || stopped) && (
                  <AgentTurn
                    // biome-ignore lint/suspicious/noArrayIndexKey: rows are only appended
                    key={`t${i}`}
                    kind="claude"
                    running={busy}
                    footer={busy || (last && ask) ? undefined : dollars(costOf(turn))}
                  >
                    {turn.map((item, j) => (
                      <TurnItem
                        // biome-ignore lint/suspicious/noArrayIndexKey: items are only appended
                        key={j}
                        item={item}
                        live={status === "working"}
                        onReport={setReport}
                      />
                    ))}
                    {stopped && <TurnStopped>You stopped Claude.</TurnStopped>}
                  </AgentTurn>
                ),
              ];
            })}
          </AdjutantPane>
        </main>
        <SidePanel c={c} onReport={setReport} />
        {report && <ReportDialog report={report} onClose={() => setReport(null)} />}
      </div>
    </div>
  );
}

/** Adjutant's Choice, for a question or an approval. */
function AskChoice({ ask, onAnswer }: { ask: Ask; onAnswer: (text: string) => void }) {
  const approval = ask.type === "approval";
  const options = approval
    ? [
        { label: "Allow" },
        { label: "Don't allow" },
        { label: "Say what to do instead…", input: true },
      ]
    : ask.options;
  return (
    <Choice
      title={ask.title}
      cancelLabel={approval ? "don't allow" : "skip"}
      options={options}
      onAnswer={(i, text) => onAnswer(text ?? options[i]?.label ?? "")}
      onCancel={() => onAnswer(approval ? "Don't allow" : "Skipped")}
    />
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
      // As in cc: one line per tool call. The step after the finished ones is the current one.
      return (
        <Steps>
          {item.steps.slice(0, item.shown + 1).map((step, i) => {
            const state = i < item.shown ? "done" : live ? "running" : "interrupted";
            return (
              <ToolStep
                key={`${step.verb} ${step.target}`}
                tool={step.verb}
                detail={step.target}
                state={state}
              >
                <StepOutput>
                  {state === "running" ? "Running…" : "(the tool's output, not in this draft)"}
                </StepOutput>
              </ToolStep>
            );
          })}
        </Steps>
      );
    case "projects":
      return (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          Added <ProjectChips names={item.names} />
        </div>
      );
    case "question":
      return item.answer ? <AnsweredAsk ask={item} /> : null;
    case "approval":
      return item.answer ? (
        <AnsweredAsk ask={item} />
      ) : (
        <Steps>
          <ToolStep tool="Wants to run" detail="a command" state="waiting">
            <p className="m-0 border-b px-3 py-2 text-sm">{item.detail}</p>
            <StepOutput>{item.raw}</StepOutput>
          </ToolStep>
        </Steps>
      );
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

function SidePanel({ c, onReport }: { c: Conversation; onReport: (id: ReportId) => void }) {
  const result = reportOf(c);
  const projects = projectsOf(c);
  return (
    <aside className="flex w-72 shrink-0 flex-col gap-6 overflow-y-auto border-l p-5 text-sm">
      <Fact label="Status">
        <span className="flex items-center gap-2">
          <StatusIcon conversation={c} /> {STATUS_LABEL[statusOf(c)]}
        </span>
      </Fact>
      <Fact label="People">
        {peopleOf(c).map((id) => (
          <span key={id} className="flex items-center gap-2">
            <Avatar person={id} className="size-5" /> {personOf(id).name}
            {id === c.owner && <span className="text-muted-foreground">started it</span>}
          </span>
        ))}
      </Fact>
      {projects.length > 0 && (
        <Fact label="Projects it uses">
          <ProjectTree names={projects} />
        </Fact>
      )}
      <Fact label="Cost">{dollars(costOf(c.items))}</Fact>
      {result && (
        <Fact label="Results">
          <button
            type="button"
            className="flex cursor-pointer gap-2 text-left hover:text-primary"
            onClick={() => onReport(result)}
          >
            <FileText className="mt-0.5 size-3.5 shrink-0" /> {REPORTS[result].title}
          </button>
        </Fact>
      )}
    </aside>
  );
}

function ReportDialog({ report, onClose }: { report: ReportId; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="top-[6vh] max-h-[88vh] w-200">
        <header className="flex h-11 shrink-0 items-center gap-2 border-b px-4">
          <FileText className="size-3.5 text-muted-foreground" aria-hidden />
          <DialogTitle className="min-w-0 flex-1 truncate font-normal">
            {REPORTS[report].title}
          </DialogTitle>
          <ReportActions report={report} />
          <IconButton label="Close" onClick={onClose}>
            <X />
          </IconButton>
        </header>
        <div className="min-h-0 overflow-y-auto p-8">
          <Prose variant="document">{REPORTS[report].body}</Prose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function ProjectTree({ names }: { names: string[] }) {
  return (
    <div className="-mx-1.5">
      <TreeLevel paths={names.map((name) => PROJECT_PATHS[name] ?? name)} depth={0} />
    </div>
  );
}

function TreeLevel({ paths, depth }: { paths: string[]; depth: number }) {
  const groups = [...new Set(paths.filter((p) => p.includes("/")).map((p) => p.split("/")[0]))];
  return (
    <ul className="m-0 list-none p-0">
      {groups.map((group = "") => (
        <TreeGroup
          key={group}
          name={group}
          paths={paths
            .filter((p) => p.startsWith(`${group}/`))
            .map((p) => p.slice(group.length + 1))}
          depth={depth}
        />
      ))}
      {paths
        .filter((p) => !p.includes("/"))
        .map((project) => (
          <li
            key={project}
            title={project}
            style={{ paddingLeft: 6 + depth * 14 + 18 }}
            className={TREE_ROW}
          >
            <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate">{project}</span>
          </li>
        ))}
    </ul>
  );
}

function TreeGroup({ name, paths, depth }: { name: string; paths: string[]; depth: number }) {
  const [open, setOpen] = useState(true);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{ paddingLeft: 6 + depth * 14 }}
        className={cn(
          TREE_ROW,
          "cursor-pointer text-left text-muted-foreground hover:bg-accent hover:text-foreground",
        )}
      >
        <ChevronRight className={cn("size-3 shrink-0", open && "rotate-90")} aria-hidden />
        <span className="truncate">{name}</span>
      </button>
      {open && <TreeLevel paths={paths} depth={depth + 1} />}
    </li>
  );
}

const TREE_ROW = "flex h-6 w-full items-center gap-1.5 rounded-sm pr-1.5";

const stepsIn = (items: Item[]) =>
  items.reduce((n, item) => n + (item.type === "work" ? item.shown : 0), 0);
const costOf = (items: Item[]) =>
  0.02 * items.filter((item) => item.type !== "message").length + 0.03 * stepsIn(items);
const contextOf = (items: Item[]) => 18_000 + 800 * items.length + 3_500 * stepsIn(items);
const dollars = (cost: number) => `$${cost.toFixed(2)}`;
