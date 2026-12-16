import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Button } from "#components/button";
import { Popover, PopoverContent, PopoverTrigger } from "#components/popover";
import { cn } from "#lib/cn";
import { HOST_ICONS, HostChip } from "./host";

export const HOST_LETTERS = "abcdefghijklmnopqrstuvwxyz".split("").map((l) => `letter-${l}`);

/**
 * A host's icon on its gateway's Settings page: the chip opens a grid of every icon and letter.
 * `value` is `null` for no icon of its own, which shows `defaultIcon`; picking Default gives `null`.
 */
export function HostIconPicker({
  value,
  defaultIcon,
  colour,
  host,
  open: initialOpen = false,
  disabled = false,
  disabledTitle,
  onChange,
}: {
  value: string | null;
  defaultIcon: string;
  colour: string;
  host: string;
  open?: boolean;
  disabled?: boolean;
  /** Why it's disabled. */
  disabledTitle?: string;
  onChange?: (icon: string | null) => void;
}) {
  const [open, setOpen] = useState(initialOpen);
  const [hovered, setHovered] = useState<string | null>(null);
  const pick = (icon: string | null) => {
    setOpen(false);
    if (icon !== value) onChange?.(icon);
  };
  const cell = (icon: string) => (
    <button
      key={icon}
      type="button"
      title={icon}
      aria-label={icon}
      aria-pressed={icon === value}
      onPointerEnter={() => setHovered(icon)}
      onPointerLeave={() => setHovered(null)}
      onClick={() => pick(icon)}
      className={cn(
        "grid size-7 cursor-pointer place-items-center rounded-sm outline-none hover:bg-accent focus-visible:bg-accent",
        icon === value && "bg-primary-soft shadow-[inset_0_0_0_1px_var(--primary)]",
      )}
    >
      <HostChip icon={icon} colour={colour} />
    </button>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        aria-label={`Icon for ${host}`}
        title={disabled ? disabledTitle : `Icon for ${host}`}
        className="flex h-6 cursor-pointer items-center gap-0.5 rounded-sm px-1 hover:bg-accent disabled:cursor-default disabled:opacity-30 data-popup-open:bg-accent"
      >
        <HostChip
          icon={value ?? defaultIcon}
          colour={colour}
          title={disabled ? undefined : (value ?? `Default (${defaultIcon})`)}
        />
        <ChevronDown className="size-3 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={`Icons for ${host}`}
        className="w-auto max-w-none p-1.5"
      >
        <Button
          size="sm"
          aria-pressed={value === null}
          className={cn(
            "mb-1.5 w-full justify-start",
            value === null && "bg-primary-soft shadow-[inset_0_0_0_1px_var(--primary)]",
          )}
          onPointerEnter={() => setHovered(null)}
          onClick={() => pick(null)}
        >
          <HostChip icon={defaultIcon} colour={colour} />
          Default <span className="text-faint-foreground">{defaultIcon}</span>
        </Button>
        <div className="grid grid-cols-9 gap-0.5">{Object.keys(HOST_ICONS).map(cell)}</div>
        <div className="my-1.5 h-px bg-input" />
        <div className="grid grid-cols-9 gap-0.5">{HOST_LETTERS.map(cell)}</div>
        <div className="mt-1.5 h-4 px-1 text-xs text-muted-foreground">
          {hovered ?? value ?? `Default (${defaultIcon})`}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** A setting saved but not in effect until something restarts. */
export function PendingDot({ title }: { title: string }) {
  return (
    <span
      role="img"
      aria-label={title}
      title={title}
      className="size-2 shrink-0 rounded-full bg-primary"
    />
  );
}
