import { Dialog, DialogContent } from "@bitplane/ui";
import {
  AccentPicker,
  ADD_GATEWAY_PAGE,
  SettingsField,
  SettingsLayout,
  SettingsNotice,
  SettingsPage,
  SettingsSection,
} from "@bitplane/ui/patterns";
import { type ReactNode, useEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import { allHosts, daemonOf, hostId, hostLabel, hostLongLabel } from "../store/hosts";
import {
  closeSettings,
  gatewayOfPage,
  gatewayPage,
  loadHost,
  openSettings,
  pickAccent,
} from "../store/settings";
import { useStore } from "../store/store";
import { unknownKeys } from "./draft";
import { fileError, loadsNothing } from "./fileStatus";
import { AddGatewayPage, GatewayPage } from "./GatewayPage";
import { HostPage, hostTone } from "./HostPage";

/**
 * cc's own settings, then each gateway with its hosts; opened from the sidebar's gear or ⌘,.
 * `children`, the store's dialog, opens nested over it.
 */
export function SettingsDialog({ children }: { children?: ReactNode }) {
  const page = useStore((s) => s.settingsPage);
  const gateways = useStore((s) => s.gateways);
  const tones = useStore(
    useShallow((s) =>
      Object.fromEntries(
        allHosts(s.gateways).map(({ host }) => {
          const id = hostId(host.key);
          return [id, hostTone(s.hosts[id], daemonOf(s, id))];
        }),
      ),
    ),
  );
  const instance = useStore((s) => {
    const daemon = daemonOf(s, page);
    return daemon.kind === "connected" ? daemon.instance : null;
  });

  const hosts = allHosts(gateways).map(({ host }) => ({
    id: hostId(host.key),
    long: hostLongLabel(gateways, host.key),
  }));
  const host = hosts.find((h) => h.id === page);
  const shownHost = host?.id;
  // Read on open, and again from the new instance a daemon restart brings.
  useEffect(() => {
    if (shownHost !== undefined && instance !== null) void loadHost(shownHost);
  }, [shownHost, instance]);

  const gateway = page !== null ? gatewayOfPage(page) : null;
  const shown =
    host !== undefined
      ? host.id
      : page === ADD_GATEWAY_PAGE || (gateway !== null && gateways.some((g) => g.url === gateway))
        ? (page as string)
        : "cc";
  return (
    <Dialog open={page !== null} onOpenChange={(open) => !open && closeSettings()}>
      <DialogContent aria-label="Settings" className="top-10 w-auto" initialFocus={currentPage}>
        <SettingsLayout
          gateways={gateways.map((g) => ({
            id: gatewayPage(g.url),
            name: g.name,
            status: g.status.kind,
            hosts: g.hosts.map((h) => {
              const id = hostId(h.key);
              const tone = tones[id];
              return {
                id,
                label: hostLabel(gateways, h.key),
                title: hostLongLabel(gateways, h.key),
                tone: tone === "error" ? "destructive" : (tone ?? undefined),
              };
            }),
          }))}
          current={shown}
          onSelect={openSettings}
          onClose={closeSettings}
        >
          {host ? (
            <HostPage id={host.id} label={host.long} />
          ) : shown === ADD_GATEWAY_PAGE ? (
            <AddGatewayPage />
          ) : gateway !== null && shown !== "cc" ? (
            <GatewayPage url={gateway} />
          ) : (
            <CcPage />
          )}
        </SettingsLayout>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function CcPage() {
  const cc = useStore((s) => s.cc);
  const error = useStore((s) => s.ccError);
  if (!cc) {
    return (
      <SettingsPage title="cc">
        <p className="m-0 text-muted-foreground">Reading cc's settings…</p>
      </SettingsPage>
    );
  }
  const status = cc.file.status;
  const problem = fileError(status, cc.path, "cc");
  const others = unknownKeys(cc.file.document).filter(({ key }) => key !== "accent");
  return (
    <SettingsPage
      title="cc"
      path={cc.path}
      locked={problem !== null}
      notices={
        problem && (
          <SettingsNotice tone="destructive">
            <b>{problem}</b>. cc is using its defaults
            {loadsNothing(status) && status.invalid && "; fix the file by hand"}. Editing is locked.
          </SettingsNotice>
        )
      }
    >
      <SettingsField
        label="Accent colour"
        settingKey="accent"
        width="full"
        warnings={cc.warnings.map((warning) => warning.message)}
        error={error ?? undefined}
        description="Applied and saved at once. Edits made to the file by hand apply the next time cc starts."
      >
        <AccentPicker
          value={cc.accent}
          defaultAccent={cc.defaultAccent}
          disabled={problem !== null}
          onChange={(hex) => void pickAccent(hex)}
        />
      </SettingsField>
      {others.length > 0 && (
        <SettingsSection
          title="Other keys"
          description="Set in the file, not editable here: this cc doesn't know them."
        >
          <div className="flex flex-col font-mono text-sm text-muted-foreground">
            {others.map(({ key, value }) => (
              <div key={key}>
                {key} = {value}
              </div>
            ))}
          </div>
        </SettingsSection>
      )}
    </SettingsPage>
  );
}

/** Focus lands on the open page's nav item, not the first button in the nav. */
function currentPage(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[aria-label="Settings pages"] [aria-current="page"]');
}
