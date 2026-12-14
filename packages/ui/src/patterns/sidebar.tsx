import { ChevronsDownUp, ChevronsUpDown, Network, Plus, RefreshCw, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "#components/button";
import { cn } from "#lib/cn";
import { PanelHeader } from "./panel-header";

/** The resizable plane list on the left edge: header actions, the HostFilter, PlaneRows and the footer. */
export function Sidebar({
  children,
  hostFilter,
  planesDir,
  refreshedAt,
  envWarning,
  titlebarInset = false,
  shortcuts = {},
  onExpandAll,
  onCollapseAll,
  onRefresh,
  onCreatePlane,
  onGateways,
  onSettings,
  className,
}: {
  children?: ReactNode;
  hostFilter?: ReactNode;
  planesDir?: string;
  refreshedAt?: string;
  envWarning?: ReactNode;
  titlebarInset?: boolean;
  shortcuts?: { refresh?: string; createPlane?: string; settings?: string };
  onExpandAll?: () => void;
  onCollapseAll?: () => void;
  onRefresh?: () => void;
  onCreatePlane?: () => void;
  onGateways?: () => void;
  onSettings?: () => void;
  className?: string;
}) {
  return (
    <aside className={cn("flex min-h-0 w-70 shrink-0 flex-col border-r bg-panel", className)}>
      <PanelHeader
        title={titlebarInset ? undefined : "Planes"}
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
      <footer className="border-t px-3 py-2 font-mono text-xs break-all text-faint-foreground select-text">
        {envWarning && <div className="mb-1.5 text-warning">{envWarning}</div>}
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1" title="Resolved planes directory">
            {planesDir ?? "…"}
            {refreshedAt && <> · refreshed {refreshedAt}</>}
          </div>
          <IconButton size="icon-xs" label="Gateways" onClick={onGateways}>
            <Network />
          </IconButton>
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
