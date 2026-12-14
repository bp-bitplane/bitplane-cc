import type { ReactNode } from "react";
import { cn } from "#lib/cn";

/**
 * The 40px header of the Sidebar and the Tool panel: an uppercase title and icon actions. Drags
 * the window in Tauri.
 */
export function PanelHeader({
  title,
  actions,
  trafficLightInset = false,
  className,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  trafficLightInset?: boolean;
  className?: string;
}) {
  return (
    <header
      data-tauri-drag-region
      className={cn(
        "flex h-bar shrink-0 items-center border-b pr-2 pl-3 text-xs font-bold tracking-wider text-muted-foreground uppercase",
        trafficLightInset && "pl-traffic-light",
        className,
      )}
    >
      {title && <span className="truncate">{title}</span>}
      {actions && <span className="ml-auto flex gap-0.5 normal-case">{actions}</span>}
    </header>
  );
}
