import { Dialog, DialogContent } from "@bitplane/ui";
import { type SettingsHost, SettingsLayout, SettingsPage } from "@bitplane/ui/patterns";
import type { ReactNode } from "react";
import type { CcSettingsStateData } from "../../backend/state/CcSettingsState";
import type { HostSettingsPage } from "../../backend/state/hostSettings";
import { CcPage } from "./CcPage";
import { GatewayPage, type GatewayPageActions } from "./gateway/GatewayPage";
import type { GatewayPageView } from "./gateway/gatewayPageView";
import { HostPage, type HostPageActions } from "./host/HostPage";
import {
  CC_PAGE,
  type DaemonCardView,
  GATEWAY_PAGE,
  hostOfPage,
  hostPage,
  type SettingsPageId,
  settingsPage,
} from "./settingsView";

export interface SettingsActions {
  onSelect: (page: SettingsPageId) => void;
  onClose: () => void;
  onAccent: (accent: string) => Promise<string | undefined>;
  gateway: GatewayPageActions;
  host: HostPageActions;
}

// cc's own settings, then the gateway with its hosts; opened from the Sidebar's gear or ⌘,.
// `children`, a dialog of its own such as a restart's confirmation, opens over it.
export function SettingsDialog({
  page,
  cc,
  gateway,
  tones,
  host,
  actions,
  children,
}: {
  page: SettingsPageId;
  cc: CcSettingsStateData | undefined;
  gateway: GatewayPageView;
  // Each host's tone in the nav.
  tones: ReadonlyMap<string, SettingsHost["tone"]>;
  host?: { readonly card: DaemonCardView; readonly page: HostSettingsPage | undefined };
  actions: SettingsActions;
  children?: ReactNode;
}) {
  const hostId = hostOfPage(page);
  const listed = hostId !== null && gateway.hosts.some((h) => h.id === hostId);
  const shown = listed ? page : page === GATEWAY_PAGE ? GATEWAY_PAGE : CC_PAGE;
  return (
    <Dialog open onOpenChange={(open) => !open && actions.onClose()}>
      <DialogContent aria-label="Settings" className="top-10 w-auto" initialFocus={currentPage}>
        <SettingsLayout
          addGateway={false}
          gateways={[
            {
              id: GATEWAY_PAGE,
              name: gateway.name,
              status: gateway.status,
              hosts: gateway.hosts.map((h) => ({
                id: hostPage(h.id),
                label: h.id,
                title: `${h.id} · via ${gateway.name}`,
                tone: tones.get(h.id),
              })),
            },
          ]}
          current={shown}
          onSelect={(id) => actions.onSelect(settingsPage(id))}
          onClose={actions.onClose}
        >
          {listed && hostId !== null && host ? (
            <HostPage
              hostId={hostId}
              label={`${hostId} · via ${gateway.name}`}
              card={host.card}
              page={host.page}
              actions={actions.host}
            />
          ) : shown === GATEWAY_PAGE ? (
            <GatewayPage view={gateway} actions={actions.gateway} />
          ) : cc ? (
            <CcPage cc={cc} onAccent={actions.onAccent} />
          ) : (
            <SettingsPage title="cc">
              <p className="m-0 text-muted-foreground">Reading cc's settings…</p>
            </SettingsPage>
          )}
        </SettingsLayout>
        {children}
      </DialogContent>
    </Dialog>
  );
}

// Focus lands on the open page's nav item, not the first button in the nav.
function currentPage(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[aria-label="Settings pages"] [aria-current="page"]');
}
