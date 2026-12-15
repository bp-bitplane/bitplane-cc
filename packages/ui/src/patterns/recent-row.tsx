import { X } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";

/**
 * One session in the Sidebar's Recent list: its slot, its title over its plane, and its host's
 * chip over how long ago it last replied.
 */
export function RecentRow({
  slot,
  label,
  ariaLabel,
  title,
  plane,
  chip,
  time,
  timeTitle,
  current = false,
  onSelect,
  onClose,
}: {
  slot: ReactNode;
  label: string;
  ariaLabel?: string;
  title?: string;
  plane: string;
  /** The host's chip; left out while one host is shown. */
  chip?: ReactNode;
  time: string;
  timeTitle?: string;
  current?: boolean;
  onSelect?: () => void;
  onClose?: () => void;
}) {
  return (
    <div
      className={cn(
        "group mx-1.5 flex items-center gap-2 rounded-md pr-1 pl-2 [--slot-bg:var(--panel)] hover:bg-accent",
        current && "bg-primary-soft [--slot-bg:var(--primary-soft)]",
      )}
    >
      {slot}
      <button
        type="button"
        tabIndex={-1}
        aria-label={ariaLabel ?? label}
        aria-current={current || undefined}
        title={title}
        onClick={onSelect}
        className="flex min-w-0 flex-1 cursor-pointer flex-col py-1.5 text-left"
      >
        <span
          className={cn(
            "truncate font-mono text-sm",
            current ? "font-semibold text-primary-text" : "text-foreground",
          )}
        >
          {plane}
        </span>
        <span className="truncate text-xs text-faint-foreground">{label}</span>
      </button>
      {onClose && (
        <IconButton
          size="icon-xs"
          label={`Close ${ariaLabel ?? label}`}
          tabIndex={-1}
          onClick={onClose}
          className="hidden text-current opacity-70 group-hover:grid hover:not-disabled:text-current"
        >
          <X />
        </IconButton>
      )}
      <span className="flex shrink-0 flex-col items-center gap-0.5 group-hover:hidden">
        {chip}
        <span
          title={timeTitle}
          className="min-w-5 text-center font-mono text-xs leading-4 text-faint-foreground"
        >
          {time}
        </span>
      </span>
    </div>
  );
}

/** Where a session falls in the Recent list, by when it last replied. */
export type RecentGroup = "hour" | "today" | "yesterday" | "week" | "older" | "none";

export const RECENT_GROUPS: { id: RecentGroup; label: string }[] = [
  { id: "hour", label: "This hour" },
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "This week" },
  { id: "older", label: "Older" },
  { id: "none", label: "No reply yet" },
];

/** `at` is the last reply in epoch ms, `0` for none; days are local calendar days. */
export function recentGroup(at: number, now: number): RecentGroup {
  if (at <= 0) return "none";
  if (now - at < 3_600_000) return "hour";
  const days = Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return days < 7 ? "week" : "older";
}

/** The label over a group of the Recent list. */
export function RecentGroupLabel({ children }: { children: ReactNode }) {
  return (
    <h3 className="m-0 truncate px-3.5 pt-2.5 pb-0.5 text-xs font-bold tracking-wider text-faint-foreground uppercase first:pt-1">
      {children}
    </h3>
  );
}

function startOfDay(at: number): number {
  const day = new Date(at);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}
