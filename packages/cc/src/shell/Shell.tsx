import { Button } from "@bitplane/ui";
import {
  Banner,
  CommandPalette,
  EmptyState,
  HostSection,
  hostColour,
  KindIcon,
  MainArea,
  PlaneRow,
  Sidebar,
  type SidebarView,
} from "@bitplane/ui/patterns";
import { useState } from "react";
import type { DaemonView, PlaneView } from "./daemonView";
import type { GatewayView } from "./gatewayView";
import { type LauncherItem, launcherItems } from "./launcherView";

/**
 * The cc window: the Sidebar with a section per host of the gateway, listing the planes of
 * the host's daemon in `daemons`, and the main area showing the selected plane, from which
 * the Launcher starts a session through `onStart`.
 */
export function Shell({
  gateway,
  daemons = new Map(),
  gatewayUrl,
  notice,
  onDismissNotice,
  onStart,
}: {
  gateway: GatewayView;
  daemons?: ReadonlyMap<string, DaemonView>;
  gatewayUrl: string;
  notice?: string;
  onDismissNotice?: () => void;
  onStart?: (hostId: string, plane: PlaneView, item: LauncherItem) => void;
}) {
  const [view, setView] = useState<SidebarView>("planes");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<{ hostId: string; planeId: string }>();
  const [launching, setLaunching] = useState(false);
  const hosts = gateway.kind === "connected" ? gateway.hosts : [];

  const daemon = selected && daemons.get(selected.hostId);
  const plane = daemon?.planes.find((p) => p.id === selected?.planeId);

  return (
    <div className="flex h-full bg-background text-foreground">
      <Sidebar
        view={view}
        onViewChange={setView}
        onExpandAll={() => setCollapsed(new Set())}
        onCollapseAll={() => setCollapsed(new Set(hosts.map((host) => host.id)))}
      >
        {view === "planes" &&
          hosts.map((host, index) => (
            <HostSection
              key={host.id}
              label={host.id}
              title={`${host.id} · via ${gatewayUrl}`}
              icon={host.icon}
              colour={hostColour(index)}
              state={host.state}
              error={host.error}
              planes={daemons.get(host.id)?.planes.length ?? 0}
              collapsed={collapsed.has(host.id)}
              onToggle={() => setCollapsed(toggled(host.id))}
            >
              {daemons.get(host.id)?.planes.map((p) => {
                const key = `${host.id}/${p.id}`;
                return (
                  <PlaneRow
                    key={key}
                    id={p.id}
                    kind={p.kind}
                    findings={[...p.findings]}
                    hostTitle={`${host.id} · via ${gatewayUrl}`}
                    tabs={[...p.tabs]}
                    selected={selected?.hostId === host.id && selected.planeId === p.id}
                    expanded={expanded.has(key)}
                    onToggle={() => setExpanded(toggled(key))}
                    onSelect={() => setSelected({ hostId: host.id, planeId: p.id })}
                  />
                );
              })}
            </HostSection>
          ))}
      </Sidebar>
      <MainArea>
        {notice !== undefined && (
          <Banner tone="destructive" onDismiss={onDismissNotice}>
            {notice}
          </Banner>
        )}
        {plane ? (
          <EmptyState
            title={plane.id}
            actions={
              <Button variant="primary" onClick={() => setLaunching(true)}>
                New session
              </Button>
            }
          >
            <code>{plane.root}</code>
          </EmptyState>
        ) : (
          <MainScreen gateway={gateway} gatewayUrl={gatewayUrl} />
        )}
      </MainArea>
      {selected && daemon && plane && (
        <Launcher
          open={launching}
          planeId={plane.id}
          items={launcherItems(daemon, plane)}
          onClose={() => setLaunching(false)}
          onPick={(item) => {
            setLaunching(false);
            onStart?.(selected.hostId, plane, item);
          }}
        />
      )}
    </div>
  );
}

/** What can be started in a plane: type to filter, ↑/↓ to move, Enter to start. */
function Launcher({
  open,
  planeId,
  items,
  onClose,
  onPick,
}: {
  open: boolean;
  planeId: string;
  items: readonly LauncherItem[];
  onClose: () => void;
  onPick: (item: LauncherItem) => void;
}) {
  const label = `Start in ${planeId}`;
  return (
    <CommandPalette
      open={open}
      onOpenChange={(next) => !next && onClose()}
      label={label}
      placeholder={`${label}…`}
      emptyText="Nothing matches"
      groups={[
        {
          id: "start",
          items: items.map((item) => ({
            id: item.id,
            label: item.label,
            icon: <KindIcon kind={item.kind} />,
            disabled: item.disabled,
            reason: item.reason,
          })),
        },
      ]}
      onPick={({ id }) => {
        const item = items.find((i) => i.id === id);
        if (item) onPick(item);
      }}
    />
  );
}

// Adds `id` to a set state, or takes it out.
const toggled = (id: string) => (current: ReadonlySet<string>) => {
  const next = new Set(current);
  if (!next.delete(id)) next.add(id);
  return next;
};

function MainScreen({ gateway, gatewayUrl }: { gateway: GatewayView; gatewayUrl: string }) {
  switch (gateway.kind) {
    case "connecting":
      return (
        <EmptyState title="Connecting to the gateway" tone="loading">
          <code>{gatewayUrl}</code>
        </EmptyState>
      );
    case "failed":
      return (
        <EmptyState title="Can't reach the gateway" tone="error">
          <code>{gatewayUrl}</code>
          <pre className="mt-2 text-left text-xs whitespace-pre-wrap">{gateway.message}</pre>
        </EmptyState>
      );
    case "connected":
      return (
        <EmptyState title="bitplane Command Center">
          Connected to <code>{gatewayUrl}</code> ·{" "}
          {gateway.hosts.length === 1 ? "1 host" : `${gateway.hosts.length} hosts`}
        </EmptyState>
      );
  }
}
