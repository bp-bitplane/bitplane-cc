import { type ReactNode, useRef, useState } from "react";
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

/** One variable; a `null` value means unset (`VAR = false`). `error` says why a save refused it. */
export function EnvTableRow({
  name,
  value,
  effect,
  tone,
  error,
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
  error?: string;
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
        {error && <p className="m-0 px-2 pb-1 text-xs text-destructive">{error}</p>}
      </TableCell>
      <TableCell className="w-27.5 text-right whitespace-nowrap">
        {effect && (
          <EffectInfo label={`${name}: what's in effect`} tone={tone} className={HOVER_REVEAL}>
            {effect}
          </EffectInfo>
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

/**
 * ⓘ (⚠ for a warning) that previews what's in effect on hover and pins it open on click: for an
 * EnvTableRow, and a SettingsField's `info`.
 */
export function EffectInfo({
  label,
  tone,
  className,
  children,
}: {
  label: string;
  tone?: Exclude<Tone, "destructive">;
  className?: string;
  children: ReactNode;
}) {
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover only previews what a click on the button pins
    <span
      className="relative inline-flex"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-pressed={pinned}
        data-tone={tone}
        onClick={() => setPinned(!pinned)}
        className={cn(
          "cursor-pointer rounded-md px-1 py-0.5 text-sm font-normal text-faint-foreground aria-pressed:opacity-100",
          tone && "opacity-100",
          tone === "warning" && "text-warning",
          tone === "pending" && "text-primary-text",
          className,
        )}
      >
        {tone === "warning" ? "⚠" : "ⓘ"}
      </button>
      {(hover || pinned) && (
        <span
          role="tooltip"
          className="absolute top-full right-0 z-10 mt-1 flex w-max max-w-90 min-w-60 flex-col gap-0.5 rounded-md border border-input bg-popover px-3 py-2 text-left text-sm whitespace-normal text-foreground shadow-md"
        >
          {children}
        </span>
      )}
    </span>
  );
}

/** Shown on the row's hover or keyboard focus, or always when it has something to say. */
const HOVER_REVEAL = "opacity-0 group-hover:opacity-100 focus-visible:opacity-100";

/** What a variable resolves to now and after a restart, for an EffectInfo. */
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
          // Cancels the edit only, not the dialog it sits in.
          e.stopPropagation();
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      className="w-full rounded-sm border border-primary bg-background px-2 py-1 font-mono text-sm text-foreground outline-none select-text"
    />
  );
}
