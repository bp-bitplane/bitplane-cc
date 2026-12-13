import { type ReactNode, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "#components/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "#components/table";
import { cn } from "#lib/cn";
import type { Tone } from "./tone";

/** An environment table in Settings (`[env]`, `[claude.env]`): rows plus an add row. */
export function EnvTable({
  label,
  children,
  onAdd,
}: {
  label: string;
  children: ReactNode;
  onAdd?: (name: string) => void;
}) {
  return (
    <Table aria-label={label}>
      <TableHeader>
        <TableRow>
          <TableHead className="w-[32%]">Variable</TableHead>
          <TableHead>Value</TableHead>
          <TableHead>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {children}
        {onAdd && (
          <TableRow>
            <TableCell colSpan={3} className="p-0">
              <InlineCell
                text=""
                label={`Add a variable to ${label}`}
                empty="+ Add variable"
                onCommit={(name) => name.trim() && onAdd(name.trim())}
              />
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

/** One variable; a `null` value means unset (`VAR = false`). */
export function EnvTableRow({
  name,
  value,
  effect,
  tone,
  edited = false,
  locked = false,
  onRename,
  onChange,
  onToggleUnset,
  onRemove,
}: {
  name: string;
  value: string | null;
  effect?: ReactNode;
  tone?: Exclude<Tone, "destructive">;
  edited?: boolean;
  locked?: boolean;
  onRename?: (name: string) => void;
  onChange?: (value: string) => void;
  onToggleUnset?: () => void;
  onRemove?: () => void;
}) {
  const action =
    "cursor-pointer rounded-md px-1.5 py-0.5 text-xs text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-accent focus-visible:opacity-100";
  return (
    <TableRow data-edited={edited} className="group">
      <TableCell className="p-0">
        <InlineCell
          text={name}
          label={`${name} name`}
          disabled={locked}
          onCommit={(to) => to.trim() && to.trim() !== name && onRename?.(to.trim())}
        />
      </TableCell>
      <TableCell className="p-0">
        {value === null ? (
          <span className="block px-2 py-1.5 font-mono text-sm text-faint-foreground italic line-through">
            unset
          </span>
        ) : (
          <InlineCell
            text={value}
            label={`${name} value`}
            disabled={locked}
            empty={'""'}
            onCommit={(to) => onChange?.(to)}
          />
        )}
      </TableCell>
      <TableCell className="w-27.5 text-right whitespace-nowrap">
        {effect && (
          <Popover>
            <PopoverTrigger
              aria-label={`${name}: what's in effect`}
              className={cn(
                "cursor-pointer rounded-md px-1 py-0.5 text-sm text-faint-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100",
                tone && "opacity-100",
                tone === "warning" && "text-warning",
                tone === "pending" && "text-primary-text",
              )}
            >
              {tone === "warning" ? "⚠" : "ⓘ"}
            </PopoverTrigger>
            <PopoverContent
              align="end"
              aria-label={`${name} in effect`}
              className="flex min-w-60 flex-col gap-0.5 text-left"
            >
              {effect}
            </PopoverContent>
          </Popover>
        )}
        {!locked && (
          <>
            <button
              type="button"
              title={value === null ? "Set a value instead" : "Unset (VAR = false)"}
              onClick={onToggleUnset}
              className={action}
            >
              {value === null ? "set" : "unset"}
            </button>
            <button
              type="button"
              title="Remove from the file"
              aria-label={`Remove ${name}`}
              onClick={onRemove}
              className={action}
            >
              ✕
            </button>
          </>
        )}
      </TableCell>
    </TableRow>
  );
}

/** What a variable resolves to now and after a restart, for an EnvTableRow's popover. */
export function EffectLines({
  now,
  next,
  unsaved = false,
  warnings = [],
}: {
  now: string;
  next?: string;
  unsaved?: boolean;
  warnings?: string[];
}) {
  return (
    <>
      <span className="mt-1 text-xs text-faint-foreground">In effect now</span>
      <span className="font-mono break-all">{now}</span>
      {next !== undefined && next !== now && (
        <>
          <span className="mt-1 text-xs text-faint-foreground">After restart</span>
          <span className="font-mono break-all text-warning">{next}</span>
        </>
      )}
      {unsaved && (
        <span className="text-muted-foreground">Unsaved — Save, then restart the daemon.</span>
      )}
      {warnings.map((warning) => (
        <span key={warning} className="text-warning">
          ⚠ {warning}
        </span>
      ))}
    </>
  );
}

function InlineCell({
  text,
  label,
  onCommit,
  disabled = false,
  empty,
}: {
  text: string;
  label: string;
  onCommit: (value: string) => void;
  disabled?: boolean;
  empty?: string;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const cancelled = useRef(false);
  if (editing === null) {
    return (
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          cancelled.current = false;
          setEditing(text);
        }}
        className={cn(
          "block w-full cursor-text rounded-sm px-2 py-1.5 text-left font-mono text-sm break-all hover:not-disabled:bg-accent disabled:cursor-default",
          !text && "text-faint-foreground",
        )}
      >
        {text || empty || " "}
      </button>
    );
  }
  return (
    <input
      // biome-ignore lint/a11y/noAutofocus: the click that opened the cell means to type in it
      autoFocus
      aria-label={label}
      value={editing}
      onChange={(e) => setEditing(e.target.value)}
      onBlur={() => {
        if (!cancelled.current) onCommit(editing);
        setEditing(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      className="w-full rounded-sm border border-primary bg-background px-2 py-1 font-mono text-sm text-foreground outline-none select-text"
    />
  );
}
