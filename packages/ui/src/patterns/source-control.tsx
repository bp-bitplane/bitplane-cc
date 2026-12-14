import { ArrowDown, ArrowUp, ChevronRight, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "#components/collapsible";
import { cn } from "#lib/cn";

export type ChangeKind =
  | "added"
  | "untracked"
  | "modified"
  | "typeChanged"
  | "renamed"
  | "copied"
  | "deleted"
  | "conflicted";

export interface Change {
  /** A trailing "/" marks a folder. */
  path: string;
  kind: ChangeKind;
  /** A rename's or copy's source. */
  from?: string;
  current?: boolean;
  /** False for a row with no file to open, e.g. an untracked folder. */
  openable?: boolean;
}

export interface ChangeGroup {
  title: "Staged" | "Changes" | "Untracked" | "Conflicts";
  changes: Change[];
}

/** One member repo in the Source control tool: its head, sync state and changed files. */
export function SourceControlSection({
  name,
  title,
  branch,
  ahead = 0,
  behind = 0,
  warning,
  groups = [],
  message,
  expanded,
  defaultExpanded = true,
  onExpandedChange,
  onOpenChange,
}: {
  name: string;
  /** The head's tooltip, e.g. the repo's path. */
  title?: string;
  branch?: string;
  ahead?: number;
  behind?: number;
  warning?: string;
  groups?: ChangeGroup[];
  message?: ReactNode;
  expanded?: boolean;
  defaultExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onOpenChange?: (change: Change, group: ChangeGroup["title"]) => void;
}) {
  const changes = groups.reduce((sum, group) => sum + group.changes.length, 0);
  return (
    <section aria-label={name} className="border-t px-1.5 pb-2 first:border-t-0">
      <Collapsible
        open={expanded}
        defaultOpen={defaultExpanded}
        onOpenChange={(open) => onExpandedChange?.(open)}
      >
        <CollapsibleTrigger
          title={title}
          className="group sticky top-0 z-[1] flex h-8 w-full cursor-pointer items-center gap-1.5 bg-panel pr-1.5 pl-0.5 text-left font-semibold"
        >
          <ChevronRight
            className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-panel-open:rotate-90"
            aria-hidden
          />
          <span className="max-w-1/2 shrink-0 truncate">{name}</span>
          {branch && (
            <span className="min-w-0 flex-1 truncate font-mono text-xs font-normal text-muted-foreground">
              {branch}
            </span>
          )}
          {ahead > 0 && <Sync title={`${ahead} ahead of upstream`} count={ahead} up />}
          {behind > 0 && <Sync title={`${behind} behind upstream`} count={behind} />}
          {warning ? (
            <TriangleAlert
              className="ml-auto size-3.5 shrink-0 text-warning"
              aria-label="warning"
            />
          ) : (
            changes > 0 && <Count title={`${changes} changes`} value={changes} />
          )}
        </CollapsibleTrigger>
        <CollapsibleContent>
          {warning && <Row warn>{warning}</Row>}
          {message && <Row>{message}</Row>}
          {groups
            .filter((group) => group.changes.length > 0)
            .map((group) => (
              <ul key={group.title} aria-label={group.title} className="m-0 list-none p-0">
                <li className="flex h-6 items-center pr-1.5 pl-6 text-xs font-semibold text-muted-foreground">
                  {group.title}
                  <Count value={group.changes.length} />
                </li>
                {group.changes.map((change) => (
                  <li key={change.path}>
                    <ChangeRow
                      change={change}
                      onOpen={onOpenChange && (() => onOpenChange(change, group.title))}
                    />
                  </li>
                ))}
              </ul>
            ))}
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}

function ChangeRow({ change, onOpen }: { change: Change; onOpen?: () => void }) {
  const trimmed = change.path.replace(/\/$/, "");
  const slash = trimmed.lastIndexOf("/");
  const dir = slash === -1 ? "" : trimmed.slice(0, slash);
  const name = trimmed.slice(slash + 1) + (change.path.endsWith("/") ? "/" : "");
  const content = (
    <>
      <span
        className={cn(
          "size-4.5 shrink-0 rounded-sm bg-current/15 text-center font-mono text-xs leading-4.5 font-semibold",
          KIND_CLASS[change.kind],
        )}
      >
        <span className="sr-only">{change.kind} </span>
        {LETTER[change.kind]}
      </span>
      <span className="flex min-w-0 flex-1">
        {/* rtl clips a long dir from the left; <bdi> keeps its slashes in order. */}
        {dir && (
          <span className="min-w-0 shrink truncate text-left text-sm text-muted-foreground [direction:rtl]">
            <bdi>{dir}/</bdi>
          </span>
        )}
        <span className="min-w-10 shrink truncate">{name}</span>
      </span>
    </>
  );
  const title = change.from ? `${change.from} → ${change.path}` : change.path;
  const row =
    "relative flex h-6 w-full items-center gap-2 rounded-md pr-1.5 pl-6 text-left whitespace-nowrap";
  if (change.openable === false) {
    return (
      <div title={title} className={row}>
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-current={change.current || undefined}
      title={title}
      onClick={onOpen}
      className={cn(
        row,
        "cursor-pointer hover:bg-accent",
        change.current &&
          "bg-primary-soft text-primary-text before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-primary hover:bg-primary-soft",
      )}
    >
      {content}
    </button>
  );
}

function Sync({ title, count, up = false }: { title: string; count: number; up?: boolean }) {
  const Arrow = up ? ArrowUp : ArrowDown;
  return (
    <span
      title={title}
      className="inline-flex items-center text-xs font-normal text-muted-foreground"
    >
      <Arrow className="size-3" aria-hidden />
      {count}
    </span>
  );
}

function Count({ value, title }: { value: number; title?: string }) {
  return (
    <span
      title={title}
      className="ml-auto min-w-4.5 rounded-full bg-card px-1 text-center text-xs font-semibold text-muted-foreground"
    >
      {value}
    </span>
  );
}

function Row({ children, warn = false }: { children: ReactNode; warn?: boolean }) {
  return (
    <p className={cn("m-0 py-1 pr-2 pl-6 break-all text-muted-foreground", warn && "text-warning")}>
      {children}
    </p>
  );
}

const LETTER: Record<ChangeKind, string> = {
  added: "A",
  untracked: "U",
  modified: "M",
  typeChanged: "T",
  renamed: "R",
  copied: "C",
  deleted: "D",
  conflicted: "!",
};

const KIND_CLASS: Record<ChangeKind, string> = {
  added: "text-primary",
  untracked: "text-primary",
  modified: "text-warning",
  typeChanged: "text-warning",
  renamed: "text-warning",
  copied: "text-warning",
  deleted: "text-destructive",
  conflicted: "text-destructive",
};
