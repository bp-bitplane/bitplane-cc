import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "#lib/cn";
import { HostAlert, HostChip, type HostError, type HostState, StatusDot } from "./host";

/**
 * One host's planes in the Sidebar, under a header with the host's chip, name, state and plane
 * count; a click on the header collapses it. A failing host shows a red mark that retries.
 */
export function HostSection({
  label,
  title,
  icon,
  colour,
  state,
  error,
  planes,
  collapsed = false,
  onToggle,
  onRetry,
  children,
}: {
  label: string;
  /** `<host> · via <gateway>`. */
  title?: string;
  icon: string;
  colour: string;
  state: HostState;
  error?: HostError;
  planes: number;
  collapsed?: boolean;
  onToggle?: () => void;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  return (
    <section aria-label={label}>
      <button
        type="button"
        tabIndex={-1}
        aria-expanded={!collapsed}
        title={title}
        onClick={onToggle}
        className="mx-1.5 mt-2 mb-0.5 flex h-6 w-[calc(100%-0.75rem)] cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase hover:bg-accent"
      >
        <ChevronRight
          className={cn("size-3 transition-transform duration-100", !collapsed && "rotate-90")}
        />
        <HostChip icon={icon} colour={colour} />
        <span className="truncate" style={{ color: colour }}>
          {label}
        </span>
        {error ? (
          <HostAlert host={label} error={error} onRetry={onRetry} />
        ) : (
          <StatusDot state={state} />
        )}
        <span className="ml-auto font-mono font-normal tracking-normal text-faint-foreground">
          {planes}
        </span>
      </button>
      {!collapsed && children}
    </section>
  );
}
