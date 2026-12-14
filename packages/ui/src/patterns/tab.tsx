import { Plus, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";

/** A Tab in the tab bar: a session tab (with its slot) or a file tab. */
export function Tab({
  label,
  suffix,
  slot,
  active = false,
  preview = false,
  title,
  onSelect,
  onClose,
}: {
  label: string;
  suffix?: string;
  slot?: ReactNode;
  active?: boolean;
  preview?: boolean;
  title?: string;
  onSelect?: () => void;
  onClose?: () => void;
}) {
  return (
    <div
      role="none"
      className={cn(
        "group flex max-w-65 min-w-0 items-center gap-1 border-b-2 border-transparent px-1.5 font-mono text-sm text-muted-foreground [--slot-bg:var(--background)] hover:text-foreground",
        active && "border-primary text-foreground",
      )}
    >
      <button
        type="button"
        role="tab"
        aria-selected={active}
        title={title ?? label}
        onClick={onSelect}
        className={cn(
          "flex h-full min-w-0 cursor-pointer items-center gap-1.5 px-1.5",
          preview && "italic",
        )}
      >
        {slot}
        <span className="truncate">{label}</span>
        {suffix && <span className="ml-1.5 shrink-0 text-muted-foreground">{suffix}</span>}
      </button>
      {onClose && (
        // Out of the tab order and the tablist's accessibility tree; ⌘W closes the active tab.
        <IconButton
          size="icon-xs"
          label={`Close ${label}`}
          onClick={onClose}
          tabIndex={-1}
          aria-hidden
          className={cn(
            "text-current opacity-0 group-hover:opacity-70 hover:not-disabled:text-current",
            active && "opacity-70",
          )}
        >
          <X />
        </IconButton>
      )}
    </div>
  );
}

/** The selected plane's Tabs and the new-session button; `trailing` (a HostCrumb) ends the strip. */
export function TabBar({
  children,
  onNewSession,
  newSessionLabel = "New session",
  trailing,
  className,
  ...props
}: ComponentProps<"div"> & {
  onNewSession?: () => void;
  newSessionLabel?: string;
  trailing?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex h-bar shrink-0 items-stretch overflow-x-auto border-b bg-background px-2 [scrollbar-width:none]",
        className,
      )}
    >
      <div role="tablist" className="flex items-stretch gap-0.5" {...props}>
        {children}
      </div>
      {onNewSession && (
        <IconButton label={newSessionLabel} onClick={onNewSession} className="h-full w-auto px-3">
          <Plus />
        </IconButton>
      )}
      {trailing}
    </div>
  );
}
