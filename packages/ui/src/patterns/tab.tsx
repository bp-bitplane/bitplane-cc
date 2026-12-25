import { Plus, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";

/**
 * A Tab in the tab bar: a session tab (with its slot) or a file tab. `editor` (a
 * TabRenameInput) takes the label's place while the tab is being renamed.
 */
export function Tab({
  label,
  ariaLabel,
  suffix,
  slot,
  active = false,
  preview = false,
  title,
  editor,
  onSelect,
  onDoubleClick,
  onClose,
}: {
  label: string;
  /** The tab's accessible name when it differs from `label`, e.g. "1 · zsh". */
  ariaLabel?: string;
  suffix?: string;
  slot?: ReactNode;
  active?: boolean;
  preview?: boolean;
  title?: string;
  editor?: ReactNode;
  onSelect?: () => void;
  onDoubleClick?: () => void;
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
      {editor ? (
        <span className="flex h-full min-w-0 items-center gap-1.5 px-1.5">
          {slot}
          {editor}
        </span>
      ) : (
        // Out of the tab order like the rest of the window chrome; shortcuts move between tabs.
        <button
          type="button"
          role="tab"
          aria-selected={active}
          aria-label={ariaLabel}
          title={title ?? label}
          tabIndex={-1}
          onClick={onSelect}
          onDoubleClick={onDoubleClick}
          className={cn(
            "flex h-full min-w-0 cursor-pointer items-center gap-1.5 px-1.5",
            preview && "italic",
          )}
        >
          {slot}
          {/* The name keeps its width up to the whole space; only the suffix gives way. */}
          <span className="flex min-w-0">
            <span className="max-w-full shrink-0 truncate">{label}</span>
            {suffix && (
              <span className="ml-1.5 min-w-0 truncate text-muted-foreground">{suffix}</span>
            )}
          </span>
        </button>
      )}
      {onClose && (
        // Out of the tab order; ⌘W closes the active tab.
        <IconButton
          size="icon-xs"
          label={`Close ${ariaLabel ?? label}`}
          onClick={onClose}
          tabIndex={-1}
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

/** The field a Tab shows while it's being renamed. */
export function TabRenameInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-6 w-36 rounded-sm border border-primary bg-background px-1.5 font-mono text-sm text-foreground outline-none",
        className,
      )}
      {...props}
    />
  );
}

/**
 * The selected plane's Tabs and the new-session button; `trailing` (a HostCrumb) ends the strip.
 * The strip drags the window in Tauri.
 */
export function TabBar({
  children,
  onNewSession,
  newSessionLabel = "New session",
  newSessionTitle,
  newSessionDisabled = false,
  trailing,
  className,
  ...props
}: ComponentProps<"div"> & {
  onNewSession?: () => void;
  newSessionLabel?: string;
  /** The button's tooltip, e.g. with its shortcut; the label by default. */
  newSessionTitle?: string;
  newSessionDisabled?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <div
      data-tauri-drag-region
      className={cn("flex h-bar shrink-0 items-stretch border-b bg-background px-2", className)}
    >
      {/* Only the tabs scroll; the new-session button and `trailing` stay in view. */}
      <div className="flex min-w-0 overflow-x-auto [scrollbar-width:none]">
        <div role="tablist" className="flex items-stretch gap-0.5" {...props}>
          {children}
        </div>
      </div>
      {onNewSession && (
        <IconButton
          label={newSessionLabel}
          title={newSessionTitle ?? newSessionLabel}
          disabled={newSessionDisabled}
          tabIndex={-1}
          onClick={onNewSession}
          className="h-full w-auto shrink-0 px-3"
        >
          <Plus />
        </IconButton>
      )}
      {trailing}
    </div>
  );
}
