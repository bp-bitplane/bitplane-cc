// PROTOTYPE: small pieces the variants share. Layouts are deliberately not shared.
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  Copy,
  Download,
  Folder,
  Hand,
  Link,
  Moon,
  Pause,
  Play,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Button, IconButton } from "#components/button";
import { cn } from "#lib/cn";
import { type Ask, type Conversation, PEOPLE, REPORTS, type ReportId, type Work } from "./data";
import { type Proto, type Scene, type Status, statusOf, type View } from "./state";

export const personOf = (id: string) => PEOPLE[id] ?? (PEOPLE.you as (typeof PEOPLE)[string]);

export function Avatar({ person, className }: { person: string; className?: string }) {
  const p = personOf(person);
  return (
    <span
      title={p.name}
      style={{ background: p.color }}
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-full text-[10px] font-semibold text-background",
        className,
      )}
    >
      {p.initials}
    </span>
  );
}

export function People({ ids }: { ids: string[] }) {
  return (
    <span className="flex -space-x-1.5">
      {ids.map((id) => (
        <Avatar key={id} person={id} className="ring-2 ring-background" />
      ))}
    </span>
  );
}

export const STATUS_LABEL: Record<Status, string> = {
  waiting: "Needs an answer",
  working: "Working",
  finished: "Finished",
};

export function StatusIcon({
  conversation,
  className,
}: {
  conversation: Conversation;
  className?: string;
}) {
  const status = statusOf(conversation);
  const cls = cn("size-3.5 shrink-0", className);
  if (status === "waiting")
    return <Hand className={cn(cls, "text-warning")} aria-label="Needs an answer" />;
  if (status === "working")
    return <CircleDashed className={cn(cls, "animate-spin text-primary")} aria-label="Working" />;
  return conversation.unread ? (
    <CircleCheck className={cn(cls, "text-primary")} aria-label="Finished, unread" />
  ) : (
    <Check className={cn(cls, "text-faint-foreground")} aria-label="Finished" />
  );
}

export function ViewTabs({ p, className }: { p: Proto; className?: string }) {
  const tab = (view: View, label: string) => (
    <button
      type="button"
      aria-pressed={p.view === view}
      onClick={() => p.setView(view)}
      className={cn(
        "h-6 flex-1 cursor-pointer rounded-sm px-3 text-sm text-muted-foreground",
        p.view === view && "bg-accent text-foreground",
      )}
    >
      {label}
    </button>
  );
  return (
    <div className={cn("flex rounded-md border p-0.5", className)}>
      {tab("mine", "Mine")}
      {tab("everyone", "Everyone")}
    </div>
  );
}

export function ProjectChips({ names }: { names: string[] }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {names.map((name) => (
        <span
          key={name}
          className="flex h-5 items-center gap-1 rounded-sm border px-1.5 text-xs text-muted-foreground"
        >
          <Folder className="size-3" aria-hidden />
          {name}
        </span>
      ))}
    </span>
  );
}

/** Proposal from the issue: one collapsed line per group of steps, which opens to its details. */
export function WorkLine({ work, live }: { work: Work; live: boolean }) {
  const [open, setOpen] = useState(false);
  const running = live && work.shown < work.steps.length;
  const step = work.steps[work.shown];
  return (
    <div className="text-sm text-muted-foreground">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex max-w-full cursor-pointer items-center gap-2 text-left hover:text-foreground"
      >
        {running ? (
          <CircleDashed className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden />
        ) : (
          <ChevronRight className={cn("size-3.5 shrink-0", open && "rotate-90")} aria-hidden />
        )}
        <span className="shrink-0">{running ? `${work.doing}…` : work.done}</span>
        {running && !open && step && (
          <span className="truncate text-faint-foreground">{step.target}</span>
        )}
      </button>
      {open && <WorkSteps work={work} live={live} className="mt-1.5 ml-1.5 border-l pl-4" />}
    </div>
  );
}

export function WorkSteps({
  work,
  live,
  className,
}: {
  work: Work;
  live: boolean;
  className?: string;
}) {
  return (
    <ul className={cn("m-0 flex list-none flex-col gap-1 p-0 text-sm", className)}>
      {work.steps.slice(0, work.shown + (live ? 1 : 0)).map((step, i) => (
        <li key={`${step.verb} ${step.target}`} className="flex gap-2 text-muted-foreground">
          <span className="w-18 shrink-0 text-faint-foreground">{step.verb}</span>
          <span className={cn("truncate", i === work.shown && "animate-agent-pulse")}>
            {step.target}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** An ask that has its answer, and who gave it. */
export function AnsweredAsk({ ask }: { ask: Ask }) {
  return (
    <div className="rounded-md border px-3 py-2 text-sm">
      <div className="text-muted-foreground">{ask.title}</div>
      <div className="mt-1 flex items-center gap-2">
        <Avatar person={ask.answer?.by ?? "you"} className="size-5" />
        {ask.answer?.text}
      </div>
    </div>
  );
}

/** What exactly the agent wants to run, for people who can read it. */
export function RawDetail({ raw }: { raw: string }) {
  return (
    <details className="text-sm text-muted-foreground">
      <summary className="cursor-pointer hover:text-foreground">Exact command</summary>
      <pre className="mt-1.5 mb-0 overflow-x-auto rounded-md border bg-background px-3 py-2 font-mono text-xs whitespace-pre-wrap">
        {raw}
      </pre>
    </details>
  );
}

/** Stubs: nothing is copied or downloaded. */
export function ReportActions({ report }: { report: ReportId }) {
  const [said, setSaid] = useState("");
  return (
    <span className="flex items-center gap-1" title={REPORTS[report].title}>
      {said && <span className="mr-1 text-sm text-muted-foreground">{said}</span>}
      <IconButton label="Copy the text" onClick={() => setSaid("Copied")}>
        <Copy />
      </IconButton>
      <IconButton label="Copy a link" onClick={() => setSaid("Link copied")}>
        <Link />
      </IconButton>
      <IconButton label="Download" onClick={() => setSaid("Downloaded")}>
        <Download />
      </IconButton>
    </span>
  );
}

/** Buttons for an ask, with a field for the answers that are typed. */
export function AskButtons({ ask, onAnswer }: { ask: Ask; onAnswer: (text: string) => void }) {
  const [text, setText] = useState("");
  const options =
    ask.type === "approval" ? [{ label: "Allow" }, { label: "Don't allow" }] : ask.options;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {options
          .filter((o) => !("input" in o && o.input))
          .map((o, i) => (
            <Button
              key={o.label}
              variant={ask.type === "approval" && i === 0 ? "primary" : "outline"}
              title={"description" in o ? o.description : undefined}
              onClick={() => onAnswer(o.label)}
            >
              {o.label}
            </Button>
          ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) onAnswer(text.trim());
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            ask.type === "approval" ? "Or say what to do instead…" : "Or answer in your own words…"
          }
          className="h-7 w-full rounded-md border border-input bg-background px-2 text-base outline-none placeholder:text-muted-foreground focus:border-primary"
        />
      </form>
    </div>
  );
}

export function Logo() {
  return <span className="text-lg font-semibold">Conflux</span>;
}

const SCENES: { key: Scene; label: string }[] = [
  { key: "new", label: "New" },
  { key: "working", label: "Working" },
  { key: "question", label: "Question" },
  { key: "approval", label: "Approval" },
  { key: "report", label: "Report" },
];

/** Not part of the design: flips variants and jumps between the states to judge. */
export function PrototypeBar({
  p,
  variants,
  current,
  onChange,
}: {
  p: Proto;
  variants: { key: string; name: string }[];
  current: string;
  onChange: (key: string) => void;
}) {
  const index = variants.findIndex((v) => v.key === current);
  const step = (d: number) =>
    onChange(variants[(index + d + variants.length) % variants.length]?.key ?? current);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const theme = () => {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
  };
  return (
    <div className="flex h-11 shrink-0 items-center justify-center gap-1 border-t-2 border-[#ff2bd6] bg-[#000] font-mono text-sm text-[#fff]">
      <BarButton label="Previous variant" onClick={() => step(-1)}>
        <ChevronLeft className="size-4" />
      </BarButton>
      <span className="w-52 text-center">
        {current} · {variants[index]?.name}
      </span>
      <BarButton label="Next variant" onClick={() => step(1)}>
        <ChevronRight className="size-4" />
      </BarButton>
      <span className="mx-2 h-5 w-px bg-[#555]" />
      {SCENES.map(({ key, label }) => (
        <BarButton
          key={key}
          label={`Show: ${label}`}
          on={p.scene === key}
          onClick={() => p.jump(key)}
        >
          {label}
        </BarButton>
      ))}
      <span className="mx-2 h-5 w-px bg-[#555]" />
      <BarButton
        label={p.paused ? "Let the agents work" : "Pause the agents"}
        on={p.paused}
        onClick={() => p.setPaused(!p.paused)}
      >
        {p.paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
      </BarButton>
      <BarButton label="Dark or light" onClick={theme}>
        <Moon className="size-3.5" />
      </BarButton>
    </div>
  );
}

function BarButton({
  label,
  on,
  onClick,
  children,
}: {
  label: string;
  on?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex h-7 cursor-pointer items-center rounded-full px-2.5 hover:bg-[#333]",
        on && "bg-[#ff2bd6] text-[#000] hover:bg-[#ff2bd6]",
      )}
    >
      {children}
    </button>
  );
}
