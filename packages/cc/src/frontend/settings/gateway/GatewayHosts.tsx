import { Button } from "@bitplane/ui";
import { HostIconPicker, PendingDot, StatusDot } from "@bitplane/ui/patterns";
import { useState } from "react";
import type { GatewayPageActions } from "./GatewayPage";
import type { GatewayPageView } from "./gatewayPageView";

export function GatewayHosts({
  view,
  actions,
}: {
  view: GatewayPageView;
  actions: GatewayPageActions;
}) {
  const [error, setError] = useState<string>();
  if (view.status === "failed") {
    return (
      <p className="m-0 text-muted-foreground">None listed: cc can't reach the gateway to ask.</p>
    );
  }
  if (view.hosts.length === 0) return <p className="m-0 text-muted-foreground">None listed.</p>;
  return (
    <>
      <ul aria-label="Hosts" className="m-0 flex list-none flex-col gap-1.5 p-0">
        {view.hosts.map((host) => (
          <li key={host.id} className="flex items-center gap-2">
            <StatusDot state={host.state} />
            <HostIconPicker
              value={host.pickedIcon}
              defaultIcon={host.defaultIcon}
              colour={host.colour}
              host={host.id}
              disabled={view.tooOld}
              disabledTitle="Update the gateway to change icons"
              onChange={(icon) => void actions.onIcon(host.id, icon).then(setError)}
            />
            <Button variant="link" onClick={() => actions.onOpenHost(host.id)}>
              {host.id}
            </Button>
            {host.pendingIcon && <PendingDot title="Applies after the gateway restarts" />}
            <span className="text-sm text-faint-foreground">
              {host.planes} {host.planes === 1 ? "plane" : "planes"}
            </span>
          </li>
        ))}
      </ul>
      {error && <p className="m-0 mt-2 text-sm text-destructive">Couldn't save: {error}</p>}
    </>
  );
}
