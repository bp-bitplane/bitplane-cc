import type { ComponentProps } from "react";
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  menuClasses,
} from "#components/context-menu";
import { cn } from "#lib/cn";

/** One menu definition, rendered natively by cc in Tauri and by these components elsewhere. */
export type MenuEntry = MenuAction | "separator";

export interface MenuAction {
  label: string;
  run: () => void;
  disabled?: boolean;
  shortcut?: string;
}

/** The entries as items of a `ContextMenuContent`. */
export function ContextMenuEntries({ entries }: { entries: MenuEntry[] }) {
  return entries.map((entry, index) =>
    entry === "separator" ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: separators have nothing else to key on
      <ContextMenuSeparator key={index} />
    ) : (
      <ContextMenuItem key={entry.label} disabled={entry.disabled} onClick={entry.run}>
        {entry.label}
        {entry.shortcut && <ContextMenuShortcut>{entry.shortcut}</ContextMenuShortcut>}
      </ContextMenuItem>
    ),
  );
}

/**
 * The entries as a static menu panel, for hosts that open and position the menu themselves
 * (the Files tool's @pierre/trees); `onDone` runs after an action so the host can close it.
 */
export function MenuPanel({
  entries,
  onDone,
  className,
  ...props
}: { entries: MenuEntry[]; onDone?: () => void } & ComponentProps<"div">) {
  return (
    <div role="menu" className={cn(menuClasses.popup, className)} {...props}>
      {entries.map((entry, index) =>
        entry === "separator" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: separators have nothing else to key on
          <hr key={index} className={menuClasses.separator} />
        ) : (
          <button
            key={entry.label}
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            className={cn(
              menuClasses.item,
              "hover:not-disabled:bg-primary-soft focus-visible:bg-primary-soft disabled:text-faint-foreground",
            )}
            onClick={() => {
              entry.run();
              onDone?.();
            }}
          >
            {entry.label}
            {entry.shortcut && <span className={menuClasses.shortcut}>{entry.shortcut}</span>}
          </button>
        ),
      )}
    </div>
  );
}
