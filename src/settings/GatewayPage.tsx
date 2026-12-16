import { Button, Input } from "@bitplane/ui";
import {
  BehindMark,
  GatewayCard,
  HostIconPicker,
  PendingDot,
  SettingsAction,
  SettingsField,
  SettingsPage,
  SettingsSection,
  StatusDot,
} from "@bitplane/ui/patterns";
import { type ReactNode, useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { GatewayView } from "../ipc";
import {
  defaultHostIcon,
  hostColour,
  hostId,
  hostLabel,
  hostLongLabel,
  hostState,
  updateAvailable,
} from "../store/hosts";
import { gatewayPage, openSettings, requestGatewayRestart, setHostIcon } from "../store/settings";
import {
  removeGateway,
  retryGateway,
  revealGatewayConfig,
  setGateway,
  useStore,
} from "../store/store";

/** A gateway cc connects to: its status, name, address and hosts. cc's own can't be removed. */
export function GatewayPage({ url }: { url: string }) {
  const gateway = useStore((s) => s.gateways.find((g) => g.url === url));
  const planes = usePlaneCounts(gateway);
  if (!gateway) return null;
  const { status } = gateway;
  return (
    <SettingsPage
      title={gateway.name}
      status={
        <GatewayCard
          status={status.kind}
          summary={
            status.kind === "connected"
              ? `bpg-server ${status.version} · ${gateway.own || status.mode === "onDemand" ? "started by cc" : "remote"}`
              : status.kind === "connecting"
                ? "Connecting…"
                : "Unreachable"
          }
          facts={
            status.kind === "connected"
              ? [
                  { label: "Hosts", value: String(gateway.hosts.length) },
                  {
                    label: "Planes",
                    value: String(Object.values(planes).reduce((sum, n) => sum + n, 0)),
                  },
                ]
              : []
          }
          error={status.kind === "failed" ? status.message : undefined}
          outside={!gateway.restartable && gateway.pendingRestart === true ? OUTSIDE_CC : undefined}
          restartAttention={gateway.pendingRestart === true}
          restartTitle={
            gateway.pendingRestart
              ? "Restart the gateway to apply saved settings"
              : "Restart the gateway"
          }
          onRetry={() => void retryGateway(url)}
          onRestart={gateway.restartable ? () => void requestGatewayRestart(url) : undefined}
        />
      }
    >
      <NameField gateway={gateway} />
      <SettingsField
        label="URL"
        description={
          gateway.own
            ? "cc starts this gateway itself, on this address."
            : "cc knows a gateway by its address; to move one, add the new address and remove this one."
        }
      >
        <Input
          value={url}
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
            {gateway.own && gateway.configPath && (
              <>
                {" "}
                This computer's is <Code>{gateway.configPath}</Code>{" "}
                <Button
                  variant="link"
                  className="text-current underline"
                  onClick={() => void revealGatewayConfig()}
                >
                  Reveal
                </Button>
              </>
            )}
          </>
        }
      >
        <Hosts gateway={gateway} planes={planes} />
      </SettingsSection>
      <RemoveSection gateway={gateway} />
    </SettingsPage>
  );
}

/** Adds a gateway by URL and name, then opens its page. */
export function AddGatewayPage() {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    try {
      await setGateway(url.trim(), name.trim() || null);
      openSettings(gatewayPage(url.trim()));
    } catch (err) {
      setError(String(err));
    }
  };
  return (
    <SettingsPage title="Add gateway">
      <SettingsField
        label="URL"
        error={error ?? undefined}
        description="Where the gateway listens."
      >
        <Input
          placeholder="http://server:7420"
          value={url}
          spellCheck={false}
          autoCapitalize="off"
          className="font-mono"
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && url.trim() !== "" && void add()}
        />
      </SettingsField>
      <SettingsField
        label="Name"
        width="sm"
        description="Shown in the host filter and in host titles."
      >
        <Input
          placeholder="e.g. build"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && url.trim() !== "" && void add()}
        />
      </SettingsField>
      <SettingsAction
        action="Add gateway"
        tone="primary"
        disabled={url.trim() === ""}
        description={
          <>
            Hosts come from the gateway's <Code>config.toml</Code>, read when the gateway starts.
          </>
        }
        onAction={() => void add()}
      />
    </SettingsPage>
  );
}

function NameField({ gateway }: { gateway: GatewayView }) {
  const [name, setName] = useState(gateway.name);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setName(gateway.name), [gateway.name]);
  const rename = async () => {
    if (name.trim() === gateway.name) return;
    try {
      await setGateway(gateway.url, name.trim() || null);
      setError(null);
    } catch (err) {
      setError(String(err));
      setName(gateway.name);
    }
  };
  return (
    <SettingsField
      label="Name"
      width="sm"
      error={error ?? undefined}
      description="Shown in the host filter and in host titles. Saved at once."
    >
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => void rename()}
        onKeyDown={(e) => e.key === "Enter" && void rename()}
      />
    </SettingsField>
  );
}

function Hosts({ gateway, planes }: { gateway: GatewayView; planes: Record<string, number> }) {
  const states = useStore(
    useShallow((s) =>
      Object.fromEntries(gateway.hosts.map((h) => [hostId(h.key), hostState(s, hostId(h.key))])),
    ),
  );
  const updates = useStore(
    useShallow((s) =>
      Object.fromEntries(
        gateway.hosts.map((h) => [hostId(h.key), updateAvailable(s, hostId(h.key))]),
      ),
    ),
  );
  const gateways = useStore((s) => s.gateways);
  const [error, setError] = useState<string | null>(null);
  const save = async (id: string, icon: string | null) => {
    try {
      await setHostIcon(id, icon);
      setError(null);
    } catch (err) {
      setError(String(err));
    }
  };
  if (gateway.status.kind === "failed") {
    return (
      <p className="m-0 text-muted-foreground">None listed: cc can't reach the gateway to ask.</p>
    );
  }
  if (gateway.hosts.length === 0) {
    return <p className="m-0 text-muted-foreground">None listed.</p>;
  }
  return (
    <>
      <ul aria-label="Hosts" className="m-0 flex list-none flex-col gap-1.5 p-0">
        {gateway.hosts.map((host) => {
          const id = hostId(host.key);
          const count = planes[id] ?? 0;
          const saved = host.savedIcon;
          return (
            <li key={id} className="flex items-center gap-2">
              <StatusDot state={states[id] ?? "unknown"} />
              <HostIconPicker
                value={saved === null ? host.icon : saved || null}
                defaultIcon={defaultHostIcon(host)}
                colour={hostColour(gateways, id)}
                host={hostLabel(gateways, host.key)}
                disabled={gateway.pendingRestart === null}
                disabledTitle="Update the gateway to change icons"
                onChange={(icon) => void save(id, icon)}
              />
              <Button
                variant="link"
                title={hostLongLabel(gateways, host.key)}
                onClick={() => openSettings(id)}
              >
                {hostLabel(gateways, host.key)}
              </Button>
              {saved !== null && <PendingDot title="Applies after the gateway restarts" />}
              {updates[id] && <BehindMark version={updates[id]} />}
              <span className="text-sm text-faint-foreground">
                {count} {count === 1 ? "plane" : "planes"}
              </span>
            </li>
          );
        })}
      </ul>
      {error && <p className="m-0 mt-2 text-sm text-destructive">Couldn't save: {error}</p>}
    </>
  );
}

function RemoveSection({ gateway }: { gateway: GatewayView }) {
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    try {
      await removeGateway(gateway.url);
      openSettings("cc");
    } catch (err) {
      setError(String(err));
    }
  };
  return (
    <SettingsSection title="Remove gateway">
      <SettingsAction
        action="Remove gateway"
        tone="destructive"
        disabled={gateway.own}
        description={
          gateway.own
            ? "cc starts this gateway itself, so it can't be removed."
            : "Its hosts and their planes disappear from cc; nothing on the server changes."
        }
        onAction={() => void remove()}
      />
      {error && <p className="m-0 text-sm text-destructive">{error}</p>}
    </SettingsSection>
  );
}

/** Planes per host id of `gateway`. */
function usePlaneCounts(gateway: GatewayView | undefined): Record<string, number> {
  return useStore(
    useShallow((s) => {
      const counts: Record<string, number> = {};
      for (const plane of s.planes.planes) {
        if (plane.host.gateway !== gateway?.url) continue;
        const id = hostId(plane.host);
        counts[id] = (counts[id] ?? 0) + 1;
      }
      return counts;
    }),
  );
}

const OUTSIDE_CC = "Started outside cc: restart bpg-server on its machine.";

function Code({ children }: { children: ReactNode }) {
  return <code className="font-mono">{children}</code>;
}
