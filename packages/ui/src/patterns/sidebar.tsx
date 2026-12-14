import { ChevronsDownUp, ChevronsUpDown, Plus, RefreshCw, Settings } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";
import { PanelHeader } from "./panel-header";

/**
 * The resizable plane list on the left edge: header actions, the HostFilter, PlaneRows and the
 * footer. `resizeHandle` sits on its right edge; `style` carries the width it sets.
 */
export function Sidebar({
  children,
  hostFilter,
  resizeHandle,
  footerActions,
  planesDir,
  refreshedAt,
  envWarning,
  titlebarInset = false,
  hideTitle = titlebarInset,
  shortcuts = {},
  onExpandAll,
  onCollapseAll,
  onRefresh,
  onCreatePlane,
  onSettings,
  className,
  style,
}: {
  children?: ReactNode;
  hostFilter?: ReactNode;
  resizeHandle?: ReactNode;
  /** Before Settings in the footer. */
  footerActions?: ReactNode;
  planesDir?: string;
  refreshedAt?: string;
  envWarning?: ReactNode;
  titlebarInset?: boolean;
  /** On macOS the traffic lights take the title's place, fullscreen too. */
  hideTitle?: boolean;
  shortcuts?: { refresh?: string; createPlane?: string; settings?: string };
  onExpandAll?: () => void;
  onCollapseAll?: () => void;
  onRefresh?: () => void;
  onCreatePlane?: () => void;
  onSettings?: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <aside
      className={cn("relative flex min-h-0 w-70 shrink-0 flex-col border-r bg-panel", className)}
      style={style}
    >
      {resizeHandle}
      <PanelHeader
        title={hideTitle ? undefined : "Planes"}
        trafficLightInset={titlebarInset}
        actions={
          <>
            <IconButton label="Expand all" onClick={onExpandAll}>
              <ChevronsUpDown />
            </IconButton>
            <IconButton label="Collapse all" onClick={onCollapseAll}>
              <ChevronsDownUp />
            </IconButton>
            <IconButton label={withShortcut("Refresh", shortcuts.refresh)} onClick={onRefresh}>
              <RefreshCw />
            </IconButton>
            <IconButton
              label={withShortcut("Create plane", shortcuts.createPlane)}
              onClick={onCreatePlane}
            >
              <Plus />
            </IconButton>
          </>
        }
      />
      {hostFilter}
      <nav aria-label="Planes" className="min-h-0 flex-1 overflow-auto py-1.5">
        {children}
      </nav>
      <footer className="border-t px-3 py-2 font-mono text-xs wrap-break-word text-faint-foreground select-text">
        {envWarning && <div className="mb-1.5 text-warning">{envWarning}</div>}
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1" title="Resolved planes directory">
            {planesDir ?? "…"}
            {refreshedAt && <> · refreshed {refreshedAt}</>}
          </div>
          {footerActions}
          <IconButton
            size="icon-xs"
            label={withShortcut("Settings", shortcuts.settings)}
            onClick={onSettings}
          >
            <Settings />
          </IconButton>
        </div>
      </footer>
    </aside>
  );
}

function withShortcut(label: string, shortcut: string | undefined): string {
  return shortcut ? `${label} (${shortcut})` : label;
}
