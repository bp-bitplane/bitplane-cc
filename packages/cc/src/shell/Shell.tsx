import {
  EmptyState,
  HostSection,
  hostColour,
  MainArea,
  Sidebar,
  type SidebarView,
} from "@bitplane/ui/patterns";
import { useState } from "react";
import type { GatewayView } from "./gatewayView";

/** The cc window: the Sidebar with a section per host of the gateway, and the main area. */
export function Shell({ gateway, gatewayUrl }: { gateway: GatewayView; gatewayUrl: string }) {
  const [view, setView] = useState<SidebarView>("planes");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const hosts = gateway.kind === "connected" ? gateway.hosts : [];

  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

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
              planes={0}
              collapsed={collapsed.has(host.id)}
              onToggle={() => toggle(host.id)}
            />
          ))}
      </Sidebar>
      <MainArea>
        <MainScreen gateway={gateway} gatewayUrl={gatewayUrl} />
      </MainArea>
    </div>
  );
}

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
