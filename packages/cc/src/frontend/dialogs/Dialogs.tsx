import type { GatewayHelloResult } from "@bitplane/protocol/schema";
import { Button, DialogDescription, DialogFooter } from "@bitplane/ui";
import { LogView } from "@bitplane/ui/patterns";
import { useRef } from "react";
import type { DaemonStateData } from "../../backend/state/DaemonState";
import type { Platform } from "../keymap";
import type { DaemonView, PlaneView } from "../shell/daemonView";
import { type LauncherItem, launcherItems } from "../shell/launcherView";
import { logText } from "../shell/mainView";
import type { HostsView } from "../shell/sidebarView";
import { CreatePlaneDialog, type CreateProblem, type ProjectsResult } from "./CreatePlaneDialog";
import type { CreateForm } from "./createPlane";
import type { DialogState } from "./dialogState";
import { Launcher } from "./Launcher";
import { ModalDialog } from "./ModalDialog";
import { Palette } from "./Palette";
import type { PaletteAction, PaletteGroup } from "./paletteView";

export interface DialogActions {
  onClose: () => void;
  onPalette?: (action: PaletteAction) => void;
  onStart?: (hostId: string, plane: PlaneView, item: LauncherItem) => void;
  onCloseSession?: (hostId: string, session: string) => void;
  // `update` starts the gateway's newer daemon version instead.
  onRestartHost?: (hostId: string, update?: boolean) => void;
  loadProjects: (hostId: string) => Promise<ProjectsResult>;
  pickFolder?: () => Promise<string | null>;
  onCreate?: (
    form: CreateForm & { readonly hostId: string },
    duplicateOf: string | undefined,
  ) => Promise<CreateProblem | undefined>;
}

/** Whichever dialog is open, from the state it shows. */
export function Dialogs({
  dialog,
  palette = [],
  hosts,
  daemons,
  states,
  gatewayUrl,
  gatewayHello,
  platform,
  actions,
}: {
  dialog: DialogState | null;
  palette?: readonly PaletteGroup[];
  hosts: HostsView;
  daemons: ReadonlyMap<string, DaemonView>;
  /** Each host's daemon state, for the watched log and the hello reply. */
  states: ReadonlyMap<string, DaemonStateData | undefined>;
  gatewayUrl: string;
  gatewayHello?: GatewayHelloResult | undefined;
  platform: Platform;
  actions: DialogActions;
}) {
  const { onClose } = actions;
  switch (dialog?.kind) {
    case undefined:
    case "settings":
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
    case "create":
      return (
        <CreatePlaneDialog
          initial={dialog.initial}
          failure={dialog.failure}
          duplicateOf={dialog.duplicateOf}
          hosts={hosts.hosts}
          planeIds={(hostId) => planeIds(states.get(hostId))}
          platform={platform}
          loadProjects={actions.loadProjects}
          pickFolder={actions.pickFolder}
          onCreate={(form) =>
            actions.onCreate?.(form, dialog.duplicateOf) ?? Promise.resolve(undefined)
          }
          onClose={onClose}
        />
      );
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
    case "confirmRestart":
      return (
        <ConfirmRestartDialog
          planes={daemons.get(dialog.hostId)?.planes ?? []}
          update={dialog.update}
          onClose={onClose}
          onConfirm={() => {
            onClose();
            actions.onRestartHost?.(dialog.hostId, dialog.update);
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
          gatewayHello={gatewayHello}
          onClose={onClose}
        />
      );
  }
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

function ConfirmRestartDialog({
  planes,
  update = false,
  onClose,
  onConfirm,
}: {
  planes: readonly PlaneView[];
  update?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const sessions = planes.flatMap((plane) => plane.tabs.map((tab) => ({ plane: plane.id, tab })));
  return (
    <ModalDialog
      title={update ? "Update the session daemon?" : "Restart the session daemon?"}
      onClose={onClose}
    >
      <DialogDescription>
        Every session's processes end. Sessions come back as fresh shells in their planes, and
        agents resume their conversations.
      </DialogDescription>
      {sessions.length > 0 && (
        <ul
          aria-label="Running sessions"
          className="m-0 flex max-h-40 list-none flex-col overflow-auto rounded-md border p-0 text-sm"
        >
          {sessions.map(({ plane, tab }) => (
            <li key={tab.id} className="flex items-center gap-2 border-b px-3 py-1 last:border-b-0">
              <span className="truncate">{tab.label}</span>
              <span className="truncate text-muted-foreground">{plane}</span>
            </li>
          ))}
        </ul>
      )}
      <DialogFooter>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={onConfirm}>
          {update ? "Update" : "Restart"}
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
  gatewayHello,
  onClose,
}: {
  hostId: string;
  gatewayUrl: string;
  host: HostsView["hosts"][number] | undefined;
  hello: DaemonStateData["hello"];
  gatewayHello: GatewayHelloResult | undefined;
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
      <p className="m-0 text-muted-foreground">Last gateway.hello reply</p>
      <LogView
        text={gatewayHello ? JSON.stringify(gatewayHello, null, 2) : "No gateway hello yet."}
        className="max-h-30 flex-none"
      />
      <DialogFooter>
        <Button onClick={onClose}>Close</Button>
      </DialogFooter>
    </ModalDialog>
  );
}

// Every id in the host's planes directory.
const planeIds = (data: DaemonStateData | undefined): string[] =>
  data?.planes?.kind === "listed" ? data.planes.model.planes.map((row) => row.id) : [];
