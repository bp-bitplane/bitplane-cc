import { Select as SelectPrimitive } from "@base-ui/react/select";
import { ChevronDown } from "lucide-react";
import { cn } from "#lib/cn";
import { usePortalContainer } from "#lib/portal";

const Select = SelectPrimitive.Root;
const SelectGroup = SelectPrimitive.Group;

function SelectTrigger({ className, children, ...props }: SelectPrimitive.Trigger.Props) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      className={cn(
        "flex h-7 w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-sm border border-input bg-background px-2 text-left text-base text-foreground outline-none hover:bg-accent focus-visible:border-primary aria-invalid:border-destructive data-disabled:cursor-default data-disabled:opacity-30 data-popup-open:bg-accent",
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon className="ml-auto shrink-0 text-muted-foreground">
        <ChevronDown className="size-3.5" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectValue({ className, ...props }: SelectPrimitive.Value.Props) {
  return (
    <SelectPrimitive.Value
      data-slot="select-value"
      className={cn(
        "flex min-w-0 flex-1 items-center gap-1.5 truncate data-placeholder:text-faint-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** The list, under the trigger by default; `alignItemWithTrigger` lays the chosen item over it as macOS does. */
function SelectContent({
  className,
  children,
  alignItemWithTrigger = false,
  sideOffset = 4,
  "aria-label": label,
  ...props
}: SelectPrimitive.Popup.Props &
  Pick<SelectPrimitive.Positioner.Props, "alignItemWithTrigger" | "sideOffset">) {
  return (
    <SelectPrimitive.Portal container={usePortalContainer()}>
      <SelectPrimitive.Positioner
        alignItemWithTrigger={alignItemWithTrigger}
        sideOffset={sideOffset}
        className="z-50 outline-none"
      >
        <SelectPrimitive.Popup
          data-slot="select-content"
          className={cn(
            "max-h-[min(var(--available-height),60vh)] min-w-(--anchor-width) overflow-auto rounded-md border border-input bg-popover p-1 text-base text-foreground shadow-md outline-none",
            className,
          )}
          {...props}
        >
          {/* The List is the listbox (the Popup turns presentational), so it takes the name. */}
          <SelectPrimitive.List aria-label={label}>{children}</SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

/** An option; put the text the trigger shows in `SelectItemText`, decorations around it. */
function SelectItem({ className, ...props }: SelectPrimitive.Item.Props) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "flex h-6.5 w-full cursor-default items-center gap-1.5 rounded-md px-2 text-left outline-none select-none data-disabled:text-faint-foreground data-highlighted:bg-accent data-selected:bg-primary-soft data-selected:text-primary-text",
        className,
      )}
      {...props}
    />
  );
}

function SelectItemText({ className, ...props }: SelectPrimitive.ItemText.Props) {
  return (
    <SelectPrimitive.ItemText
      data-slot="select-item-text"
      className={cn("min-w-0 flex-1 truncate", className)}
      {...props}
    />
  );
}

function SelectGroupLabel({ className, ...props }: SelectPrimitive.GroupLabel.Props) {
  return (
    <SelectPrimitive.GroupLabel
      data-slot="select-group-label"
      className={cn(
        "truncate px-2 pt-1.5 pb-0.5 text-xs font-bold tracking-wider text-faint-foreground uppercase",
        className,
      )}
      {...props}
    />
  );
}

function SelectSeparator({ className, ...props }: SelectPrimitive.Separator.Props) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn("mx-1 my-1 h-px bg-input", className)}
      {...props}
    />
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemText,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
