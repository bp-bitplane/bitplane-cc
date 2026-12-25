import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@bitplane/ui";
import { LogView } from "@bitplane/ui/patterns";
import { type ReactNode, type RefObject, useRef } from "react";
import type { DaemonView, PlaneView } from "../shell/daemonView";
import { type LauncherItem, launcherItems } from "../shell/launcherView";
import { logText } from "../shell/mainView";
import type { HostsView } from "../shell/sidebarView";
import type { DaemonStateData } from "../state/DaemonState";
import type { DialogState } from "./dialogState";
import { Launcher } from "./Launcher";
import { Palette } from "./Palette";
import type { PaletteAction, PaletteGroup } from "./paletteView";

export interface DialogActions {
  onClose: () => void;
  onPalette?: (action: PaletteAction) => void;
  onStart?: (hostId: string, plane: PlaneView, item: LauncherItem) => void;
  onCloseSession?: (hostId: string, session: string) => void;
}

/** Whichever dialog is open, from the state it shows. */
export function Dialogs({
  dialog,
  palette = [],
  hosts,
  daemons,
  states,
  gatewayUrl,
  actions,
}: {
  dialog: DialogState | null;
  palette?: readonly PaletteGroup[];
  hosts: HostsView;
  daemons: ReadonlyMap<string, DaemonView>;
  /** Each host's daemon state, for the watched log and the hello reply. */
  states: ReadonlyMap<string, DaemonStateData | undefined>;
  gatewayUrl: string;
  actions: DialogActions;
}) {
  const { onClose } = actions;
  switch (dialog?.kind) {
    case undefined:
      return null;
    case "palette":
      return <Palette groups={palette} onClose={onClose} onPick={(a) => actions.onPalette?.(a)} />;
    case "launcher": {
      const daemon = daemons.get(dialog.hostId);
      const plane = daemon?.planes.find((p) => p.id === dialog.planeId);
      if (!daemon || !plane) return null;
      return (
        <Launcher
          planeId={plane.id}
          items={launcherItems(daemon, plane)}
          onClose={onClose}
          onPick={(item) => {
            onClose();
            actions.onStart?.(dialog.hostId, plane, item);
          }}
        />
      );
    }
    case "createLog": {
      const log = states.get(dialog.hostId)?.jobLog;
      return (
        <PostCreateLogDialog
          planeId={dialog.planeId}
          log={log?.job === dialog.job ? logText(log) : ""}
          onClose={onClose}
        />
      );
    }
    case "closeSession":
      return (
        <CloseSessionDialog
          processName={dialog.processName}
          onClose={onClose}
          onConfirm={() => {
            onClose();
            actions.onCloseSession?.(dialog.hostId, dialog.session);
          }}
        />
      );
    case "daemonInfo":
      return (
        <DaemonInfoDialog
          hostId={dialog.hostId}
          gatewayUrl={gatewayUrl}
          host={hosts.hosts.find((h) => h.id === dialog.hostId)}
          hello={states.get(dialog.hostId)?.hello}
          onClose={onClose}
        />
      );
  }
}

/** A dialog that Escape, the backdrop and `onClose` close. */
export function ModalDialog({
  title,
  wide = false,
  initialFocus,
  onClose,
  children,
}: {
  title: string;
  wide?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size={wide ? "wide" : "default"} initialFocus={initialFocus}>
        <DialogBody className="select-text">
          <DialogTitle>{title}</DialogTitle>
          {children}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function PostCreateLogDialog({
  planeId,
  log,
  onClose,
}: {
  planeId: string;
  log: string;
  onClose: () => void;
}) {
  return (
    <ModalDialog title={`Post-create log for ${planeId}`} wide onClose={onClose}>
      <LogView text={log} className="h-75 flex-none" />
      <DialogFooter>
        <Button onClick={onClose}>Close</Button>
      </DialogFooter>
    </ModalDialog>
  );
}

function CloseSessionDialog({
  processName,
  onClose,
  onConfirm,
}: {
  processName: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  // Enter confirms, like a native sheet.
  const close = useRef<HTMLButtonElement>(null);
  return (
    <ModalDialog title="Close session?" initialFocus={close} onClose={onClose}>
      <DialogDescription>
        <code className="font-mono">{processName}</code> is still running.
      </DialogDescription>
      <DialogFooter>
        <Button onClick={onClose}>Cancel</Button>
        <Button ref={close} variant="primary" onClick={onConfirm}>
          Close
        </Button>
      </DialogFooter>
    </ModalDialog>
  );
}

function DaemonInfoDialog({
  hostId,
  gatewayUrl,
  host,
  hello,
  onClose,
}: {
  hostId: string;
  gatewayUrl: string;
  host: HostsView["hosts"][number] | undefined;
  hello: DaemonStateData["hello"];
  onClose: () => void;
}) {
  const rows: [string, string | number | null | undefined][] = [
    ["Gateway", gatewayUrl],
    ["Host", hostId],
    ["Daemon", hello && `${hello.daemon.name} ${hello.daemon.version}`],
    ["Build", hello?.daemon.build],
    ["Instance", hello?.daemon.instance],
    ["Protocol", hello?.protocolVersion],
  ];
  const status = host ? { state: host.state, error: host.error } : { state: "unknown" };
  return (
    <ModalDialog title="Session daemon" wide onClose={onClose}>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="m-0 font-mono wrap-anywhere">{value ?? "unknown"}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-muted-foreground">Status</p>
      <LogView text={JSON.stringify(status, null, 2)} className="max-h-30 flex-none" />
      <p className="m-0 text-muted-foreground">Last hello reply</p>
      <LogView
        text={hello ? JSON.stringify(hello, null, 2) : "No hello reply yet."}
        className="max-h-30 flex-none"
      />
      <DialogFooter>
        <Button onClick={onClose}>Close</Button>
      </DialogFooter>
    </ModalDialog>
  );
}
