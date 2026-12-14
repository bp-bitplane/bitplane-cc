import { Check, FolderPlus, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useId, useState } from "react";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";

export interface PickerProject {
  /** `@group/…/name`, as bp lists it. */
  spec: string;
  /** Its source repo is gone, so bp can't make a worktree of it. */
  missing?: boolean;
}

/** Create plane's members: picked specs as chips over a search, every project listed inline below. */
export function ProjectPicker({
  projects,
  picked,
  query,
  onQueryChange,
  onToggle,
  onAddPath,
  invalid = false,
}: {
  projects: PickerProject[];
  picked: string[];
  query: string;
  onQueryChange?: (query: string) => void;
  onToggle?: (spec: string) => void;
  onAddPath?: () => void;
  invalid?: boolean;
}) {
  const listId = useId();
  const results = [...projects]
    .sort((a, b) => a.spec.localeCompare(b.spec))
    .filter((p) => matchProject(p.spec, query));
  const rows = results.length + 1;
  const [active, setActive] = useState(0);
  const current = Math.min(active, rows - 1);
  const rowId = (i: number) => `${listId}-${i}`;

  const choose = (i: number) => {
    const project = results[i];
    if (!project) onAddPath?.();
    else if (!project.missing) onToggle?.(project.spec);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((current + (e.key === "ArrowDown" ? 1 : rows - 1)) % rows);
    } else if (e.key === "Enter" && !e.metaKey) {
      e.preventDefault();
      choose(current);
    } else if (e.key === "Backspace" && query === "" && picked.length > 0) {
      onToggle?.(picked[picked.length - 1] as string);
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div
        className={cn(
          "flex min-h-7 flex-wrap items-center gap-1 rounded-sm border border-input bg-background px-1 py-0.5 focus-within:border-primary",
          invalid && "border-destructive",
        )}
      >
        {picked.length > 0 && (
          <ul aria-label="Picked projects" className="contents">
            {picked.map((spec) => (
              <ProjectChip key={spec} spec={spec} onRemove={() => onToggle?.(spec)} />
            ))}
          </ul>
        )}
        <input
          role="combobox"
          aria-label="Search projects"
          aria-expanded
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={rowId(current)}
          aria-invalid={invalid || undefined}
          placeholder={picked.length > 0 ? "Add more…" : "Search projects…"}
          value={query}
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => {
            setActive(0);
            onQueryChange?.(e.target.value);
          }}
          onKeyDown={onKeyDown}
          className="h-6 min-w-24 flex-1 bg-transparent px-1 text-base text-foreground outline-none placeholder:text-faint-foreground"
        />
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label="Projects"
        aria-multiselectable
        className="flex h-44 flex-col overflow-auto rounded-md border border-input p-1"
      >
        {results.length === 0 && (
          <div className="px-2 py-1 text-faint-foreground">No projects match “{query.trim()}”</div>
        )}
        {results.map((project, i) => {
          const selected = picked.includes(project.spec);
          const { group, leaf } = splitSpec(project.spec);
          return (
            <Row
              key={project.spec}
              id={rowId(i)}
              active={i === current}
              selected={selected}
              disabled={project.missing}
              title={project.spec}
              onHover={() => setActive(i)}
              onClick={() => choose(i)}
            >
              <span className="flex size-3.5 shrink-0 items-center justify-center">
                {selected && <Check className="size-3.5" />}
              </span>
              <span className="shrink-0 font-mono">{leaf}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-faint-foreground">
                {group}
              </span>
              {project.missing && <span className="text-xs">source repo missing</span>}
            </Row>
          );
        })}
        <Row
          id={rowId(results.length)}
          active={current === results.length}
          selected={false}
          onHover={() => setActive(results.length)}
          onClick={() => choose(results.length)}
        >
          <FolderPlus className="size-3.5 shrink-0 text-muted-foreground" />
          Add path…
        </Row>
      </div>
    </div>
  );
}

/** A picked member; shows the last path segment, the full spec on hover. */
export function ProjectChip({ spec, onRemove }: { spec: string; onRemove?: () => void }) {
  return (
    <li className="flex h-5.5 max-w-full items-center gap-0.5 rounded-sm bg-primary-soft pr-0.5 pl-1.5 font-mono text-sm text-primary-text">
      <span className="truncate" title={spec}>
        {splitSpec(spec).leaf}
      </span>
      <IconButton
        size="icon-xs"
        label={`Remove ${spec}`}
        onClick={onRemove}
        className="text-current hover:not-disabled:text-foreground"
      >
        <X />
      </IconButton>
    </li>
  );
}

/** Every whitespace-separated term appears in the spec, or in the initials of its words (`dpa`). */
export function matchProject(spec: string, query: string): boolean {
  const haystack = spec.toLowerCase();
  const initials = haystack
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join("");
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => haystack.includes(term) || initials.includes(term));
}

/** `@sos/services/mailer` → group `@sos/services/`, leaf `mailer`. */
export function splitSpec(spec: string): { group: string; leaf: string } {
  const trimmed = spec.replace(/\/+$/, "");
  const cut = trimmed.lastIndexOf("/") + 1;
  return { group: trimmed.slice(0, cut), leaf: trimmed.slice(cut) };
}

function Row({
  id,
  active,
  selected,
  disabled = false,
  title,
  onHover,
  onClick,
  children,
}: {
  id: string;
  active: boolean;
  selected: boolean;
  disabled?: boolean;
  title?: string;
  onHover: () => void;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      data-highlighted={active || undefined}
      title={title}
      onMouseDown={(e) => e.preventDefault()}
      onMouseMove={onHover}
      onClick={onClick}
      className="flex h-6 w-full shrink-0 cursor-default items-center gap-1.5 rounded-md px-2 text-left aria-disabled:text-faint-foreground aria-selected:text-primary-text data-highlighted:bg-accent"
    >
      {children}
    </button>
  );
}
