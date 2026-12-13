import { Autocomplete } from "@base-ui/react/autocomplete";
import type { ReactNode } from "react";
import { Dialog, DialogContent } from "#components/dialog";
import { Kbd } from "#components/kbd";
import { cn } from "#lib/cn";

export interface CommandItem {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Shown at the row's end, e.g. a plane's badges. */
  detail?: ReactNode;
  shortcut?: string;
  disabled?: boolean;
  /** Why a disabled item can't be picked. */
  reason?: string;
}

export interface CommandGroup {
  id: string;
  label?: string;
  items: CommandItem[];
}

/** The Palette (⌘P) and Launcher (⌘T): a filter over grouped commands in a dialog. */
export function CommandPalette({
  open,
  onOpenChange,
  label,
  placeholder = label,
  groups,
  onPick,
}: {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  label: string;
  placeholder?: string;
  groups: CommandGroup[];
  onPick: (item: CommandItem) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange?.(next)}>
      <DialogContent aria-label={label}>
        <Autocomplete.Root
          items={groups}
          inline
          open
          autoHighlight="always"
          keepHighlight
          itemToStringValue={(item: CommandItem) => item.label}
          filter={(item: CommandItem, query) =>
            item.label.toLowerCase().includes(query.trim().toLowerCase())
          }
        >
          <Autocomplete.Input
            aria-label={label}
            placeholder={placeholder}
            className="w-full border-0 border-b bg-transparent px-3 py-3 text-lg text-foreground outline-none select-text placeholder:text-faint-foreground"
          />
          <Autocomplete.List className="min-h-0 overflow-auto outline-none">
            {(group: CommandGroup) => (
              <Autocomplete.Group key={group.id} items={group.items}>
                {group.label && (
                  <Autocomplete.GroupLabel className="px-3 pt-2 pb-1 text-xs font-bold tracking-wider text-faint-foreground uppercase">
                    {group.label}
                  </Autocomplete.GroupLabel>
                )}
                <Autocomplete.Collection>
                  {(item: CommandItem) => (
                    <Autocomplete.Item
                      key={item.id}
                      value={item}
                      disabled={item.disabled}
                      title={item.reason}
                      onClick={() => !item.disabled && onPick(item)}
                      className={cn(
                        "flex cursor-pointer items-center justify-between px-3 py-2 data-highlighted:bg-card data-highlighted:shadow-[inset_2px_0_var(--primary)]",
                        item.disabled && "cursor-default text-faint-foreground",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {item.icon}
                        <span className="truncate">{item.label}</span>
                        {item.reason && (
                          <span className="ml-3 truncate text-sm text-faint-foreground">
                            {item.reason}
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {item.detail}
                        {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
                      </span>
                    </Autocomplete.Item>
                  )}
                </Autocomplete.Collection>
              </Autocomplete.Group>
            )}
          </Autocomplete.List>
          <Autocomplete.Empty className="px-3 py-2 text-muted-foreground empty:hidden">
            No matches
          </Autocomplete.Empty>
        </Autocomplete.Root>
      </DialogContent>
    </Dialog>
  );
}
