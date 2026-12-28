import { Input } from "@bitplane/ui";
import { GatewayCard, SettingsField, SettingsPage, SettingsSection } from "@bitplane/ui/patterns";
import { Code } from "../Code";
import { GatewayHosts } from "./GatewayHosts";
import { GatewayNameField } from "./GatewayNameField";
import type { GatewayPageView } from "./gatewayPageView";

export interface GatewayPageActions {
  // Each resolves to why it couldn't, if it couldn't.
  onRename: (name: string | null) => Promise<string | undefined>;
  onIcon: (hostId: string, icon: string | null) => Promise<string | undefined>;
  onRetry: () => void;
  onOpenHost: (hostId: string) => void;
}

// The browser's gateway: its status, name and hosts. It comes from the configuration, and
// cc didn't start it, so it is neither added, removed nor restarted here.
export function GatewayPage({
  view,
  actions,
}: {
  view: GatewayPageView;
  actions: GatewayPageActions;
}) {
  const planes = view.hosts.reduce((sum, host) => sum + host.planes, 0);
  return (
    <SettingsPage
      title={view.name}
      status={
        <GatewayCard
          status={view.status}
          summary={
            view.status === "connected"
              ? `${["bpg-server", view.version].filter(Boolean).join(" ")} · remote`
              : view.status === "connecting"
                ? "Connecting…"
                : "Unreachable"
          }
          facts={
            view.status === "connected"
              ? [
                  { label: "Hosts", value: String(view.hosts.length) },
                  { label: "Planes", value: String(planes) },
                ]
              : []
          }
          error={view.error}
          outside={view.pendingRestart ? OUTSIDE_CC : undefined}
          restartAttention={view.pendingRestart}
          onRetry={actions.onRetry}
        />
      }
    >
      <GatewayNameField name={view.name} onRename={actions.onRename} />
      <SettingsField
        label="URL"
        description="From cc's configuration; cc connects to this gateway only."
      >
        <Input
          value={view.url}
          readOnly
          spellCheck={false}
          className="font-mono text-muted-foreground"
        />
      </SettingsField>
      <SettingsSection
        title="Hosts"
        description={
          <>
            Hosts come from the gateway's <Code>config.toml</Code>, read when the gateway starts. A
            host's icon is saved there at once and shows once the gateway restarts.
          </>
        }
      >
        <GatewayHosts view={view} actions={actions} />
      </SettingsSection>
    </SettingsPage>
  );
}

const OUTSIDE_CC = "Started outside cc: restart bpg-server on its machine.";
