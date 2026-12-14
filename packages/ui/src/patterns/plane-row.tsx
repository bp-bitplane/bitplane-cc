import { ChevronRight, X } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { Badge } from "#components/badge";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";
import { HostMark } from "./host";
import type { SessionKind } from "./kind-icon";
import { PlaneBadges, type PlaneKind } from "./plane-badges";
import { type AgentState, SessionSlot } from "./session-slot";

export interface PlaneTab {
  id: string;
  label: string;
  /** The tab's accessible name when it differs from `label`, e.g. "1 · zsh". */
  ariaLabel?: string;
  title?: string;
  suffix?: string;
  kind: SessionKind;
  agentState?: AgentState;
  agentLabel?: string;
  /** Replaces the SessionSlot built from `kind` and the agent fields. */
  slot?: ReactNode;
}

/**
 * A plane in the Sidebar, marked with its host colour, with its Tabs listed under it while
 * expanded. A `stale` plane is the last one known on a host that isn't connected. Its buttons are
 * out of the tab order, like the rest of the window chrome.
 */
export function PlaneRow({
  id,
  kind = "ready",
  hostColour,
  hostTitle,
  stale = false,
  findings,
  tabs = [],
  selected = false,
  expanded = false,
  currentTabId,
  numbered = false,
  onToggle,
  onSelect,
  onSelectTab,
  onCloseTab,
  onContextMenu,
}: {
  id: string;
  kind?: PlaneKind;
  hostColour?: string;
  /** `<host> · via <gateway>`. */
  hostTitle?: string;
  stale?: boolean;
  findings?: string[];
  tabs?: PlaneTab[];
  selected?: boolean;
  expanded?: boolean;
  currentTabId?: string;
  numbered?: boolean;
  onToggle?: () => void;
  onSelect?: () => void;
  onSelectTab?: (tab: PlaneTab) => void;
  onCloseTab?: (tab: PlaneTab) => void;
  onContextMenu?: (e: MouseEvent) => void;
}) {
  return (
    <div className={cn("mx-1.5 mb-1 rounded-lg", selected && "bg-card")}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the context menu mirrors the native one */}
      <div
        onContextMenu={onContextMenu}
        className="flex h-8 items-center gap-0.5 rounded-lg pl-1 font-semibold hover:bg-accent"
      >
        <IconButton
          size="icon-xs"
          label={expanded ? `Collapse ${id}` : `Expand ${id}`}
          aria-expanded={expanded}
          tabIndex={-1}
          onClick={onToggle}
          className={cn("rounded-sm hover:not-disabled:bg-input", tabs.length === 0 && "invisible")}
        >
          <ChevronRight
            className={cn("size-3.5 transition-transform duration-100", expanded && "rotate-90")}
            strokeWidth={1.75}
          />
        </IconButton>
        <button
          type="button"
          onClick={onSelect}
          aria-current={selected || undefined}
          title={hostTitle}
          tabIndex={-1}
          className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 pr-2 pl-0.5 text-left"
        >
          {hostColour && <HostMark colour={hostColour} />}
          <span
            className={cn(
              "flex-1 truncate",
              kind === "gone" && "text-faint-foreground line-through",
              kind === "draft" && "text-muted-foreground",
              stale && "text-faint-foreground",
            )}
          >
            {id}
          </span>
          {stale && <Badge>stale</Badge>}
          <PlaneBadges kind={kind} findings={findings} sessionCount={expanded ? 0 : tabs.length} />
        </button>
      </div>
      {expanded && tabs.length > 0 && (
        <div className="mb-1 ml-3 border-l border-input pb-1 pl-3">
          {tabs.map((tab, index) => {
            const current = selected && tab.id === currentTabId;
            return (
              <div
                key={tab.id}
                className={cn(
                  "group flex h-6 items-center justify-between gap-1.5 rounded-md pr-1 pl-2 font-mono text-sm text-muted-foreground [--slot-bg:var(--panel)] hover:bg-accent hover:text-foreground",
                  current && "rounded-sm bg-primary-soft font-semibold text-primary-text",
                )}
              >
                {tab.slot ?? (
                  <SessionSlot
                    kind={tab.kind}
                    agentState={tab.agentState}
                    agentLabel={tab.agentLabel}
                    number={numbered ? index + 1 : undefined}
                  />
                )}
                <button
                  type="button"
                  aria-label={tab.ariaLabel}
                  title={tab.title}
                  tabIndex={-1}
                  onClick={() => onSelectTab?.(tab)}
                  className="h-full min-w-0 flex-1 cursor-pointer truncate text-left"
                >
                  {tab.label}
                  {tab.suffix && (
                    <span className="ml-1.5 font-normal text-faint-foreground">{tab.suffix}</span>
                  )}
                </button>
                {onCloseTab && (
                  <IconButton
                    size="icon-xs"
                    label={`Close ${tab.ariaLabel ?? tab.label}`}
                    tabIndex={-1}
                    onClick={() => onCloseTab(tab)}
                    className="text-current opacity-0 group-hover:opacity-70 hover:not-disabled:text-current"
                  >
                    <X />
                  </IconButton>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
