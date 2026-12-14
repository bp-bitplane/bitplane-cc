import type { ReactNode } from "react";
import { IconButton } from "#components/button";

export interface ToolBarItem {
  id: string;
  label: string;
  icon: ReactNode;
  shortcut?: string;
  /** Overrides the label as the tooltip, e.g. why it is disabled. */
  title?: string;
  disabled?: boolean;
}

/** The vertical strip at the right edge that picks the Tool shown in the Tool panel. */
export function ToolBar({
  tools,
  pinned = [],
  active,
  onSelect,
}: {
  tools: ToolBarItem[];
  pinned?: ToolBarItem[];
  active?: string;
  onSelect?: (id: string) => void;
}) {
  const button = (item: ToolBarItem, pressable: boolean) => (
    <IconButton
      key={item.id}
      size="icon-lg"
      label={item.label}
      title={item.title ?? (item.shortcut ? `${item.label} (${item.shortcut})` : item.label)}
      aria-pressed={pressable ? item.id === active : undefined}
      disabled={item.disabled}
      onClick={() => onSelect?.(item.id)}
      className="relative aria-pressed:before:absolute aria-pressed:before:inset-y-1.5 aria-pressed:before:-left-1.5 aria-pressed:before:w-0.5 aria-pressed:before:rounded-full aria-pressed:before:bg-primary [&_svg:not([class*='size-'])]:size-4.5"
    >
      {item.icon}
    </IconButton>
  );
  return (
    <nav aria-label="Tools" className="flex w-11 shrink-0 flex-col items-center border-l bg-panel">
      <div className="h-bar shrink-0 self-stretch border-b" data-tauri-drag-region />
      <div className="flex flex-1 flex-col gap-1 py-1.5">{tools.map((t) => button(t, true))}</div>
      <div className="flex flex-col gap-1 py-1.5">{pinned.map((t) => button(t, false))}</div>
    </nav>
  );
}
