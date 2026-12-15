import { ChevronsDownUp, ChevronsUpDown, Plus, RefreshCw, Settings } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";
import { PanelHeader } from "./panel-header";

export type SidebarView = "planes" | "recent";

/**
 * The resizable list on the left edge: header actions, the Planes | Recent tabs with the host
 * filter at their end, and the list. `resizeHandle` sits on its right edge; `style` carries the
 * width it sets.
 */
export function Sidebar({
  children,
  view = "planes",
  hostFilter,
  resizeHandle,
  refreshTitle,
  envWarning,
  titlebarInset = false,
  shortcuts = {},
  onViewChange,
  onExpandAll,
  onCollapseAll,
  onRefresh,
  onCreatePlane,
  onSettings,
  className,
  style,
}: {
  children?: ReactNode;
  view?: SidebarView;
  hostFilter?: ReactNode;
  resizeHandle?: ReactNode;
  /** What Refresh's tooltip adds, e.g. the planes directory and when it last ran. */
  refreshTitle?: string;
  envWarning?: ReactNode;
  titlebarInset?: boolean;
  shortcuts?: { refresh?: string; createPlane?: string; settings?: string; view?: string };
  onViewChange?: (view: SidebarView) => void;
  onExpandAll?: () => void;
  onCollapseAll?: () => void;
  onRefresh?: () => void;
  onCreatePlane?: () => void;
  onSettings?: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  const refresh = withShortcut("Refresh", shortcuts.refresh);
  return (
    <aside
      className={cn("relative flex min-h-0 w-70 shrink-0 flex-col border-r bg-panel", className)}
      style={style}
    >
      {resizeHandle}
      <PanelHeader
        trafficLightInset={titlebarInset}
        actions={
          <>
            {view === "planes" && (
              <>
                <IconButton label="Expand all" onClick={onExpandAll}>
                  <ChevronsUpDown />
                </IconButton>
                <IconButton label="Collapse all" onClick={onCollapseAll}>
                  <ChevronsDownUp />
                </IconButton>
              </>
            )}
            <IconButton
              label={refresh}
              title={refreshTitle ? `${refresh}\n${refreshTitle}` : refresh}
              onClick={onRefresh}
            >
              <RefreshCw />
            </IconButton>
            <IconButton
              label={withShortcut("Create plane", shortcuts.createPlane)}
              onClick={onCreatePlane}
            >
              <Plus />
            </IconButton>
            <IconButton label={withShortcut("Settings", shortcuts.settings)} onClick={onSettings}>
              <Settings />
            </IconButton>
          </>
        }
      />
      <div className="flex shrink-0 items-center gap-3 border-b pr-1.5 pl-3">
        <div role="tablist" aria-label="Sidebar" className="flex gap-3">
          {(["planes", "recent"] as const).map((tab) => (
            <button
              key={tab}
              role="tab"
              type="button"
              tabIndex={-1}
              aria-selected={view === tab}
              title={withShortcut(tab === "planes" ? "Planes" : "Recent sessions", shortcuts.view)}
              onClick={() => onViewChange?.(tab)}
              className={cn(
                "-mb-px cursor-pointer border-b-2 border-transparent py-1.5 text-sm text-muted-foreground hover:text-foreground",
                view === tab && "border-primary font-semibold text-foreground",
              )}
            >
              {tab === "planes" ? "Planes" : "Recent"}
            </button>
          ))}
        </div>
        <span className="ml-auto">{hostFilter}</span>
      </div>
      {envWarning && (
        <div
          role="status"
          className="border-b bg-warning-bg px-3 py-1 text-xs wrap-break-word text-warning"
        >
          {envWarning}
        </div>
      )}
      <nav
        aria-label={view === "planes" ? "Planes" : "Recent sessions"}
        className="min-h-0 flex-1 overflow-auto py-1"
      >
        {children}
      </nav>
    </aside>
  );
}

function withShortcut(label: string, shortcut: string | undefined): string {
  return shortcut ? `${label} (${shortcut})` : label;
}
