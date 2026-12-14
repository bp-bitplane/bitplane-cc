import {
  Button,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Dialog as UiDialog,
} from "@bitplane/ui";
import { LogView } from "@bitplane/ui/patterns";
import { type ReactNode, type RefObject, useRef } from "react";
import { CreatePlaneDialog } from "../create-plane/CreatePlaneDialog";
import type { DaemonInfo } from "../ipc";
import { toOps } from "../settings/draft";
import { SettingsDialog } from "../settings/SettingsDialog";
import { daemonOf, planeName } from "../store/hosts";
import { sessionTitle } from "../store/selectors";
import { restartDaemon } from "../store/settings";
import { closeDialog, closeSession, type RestartSession, useStore } from "../store/store";
import { Launcher } from "./Launcher";
import { Palette } from "./Palette";

/** Settings when open, and whichever dialog the store has open: nested in Settings when it is. */
export function Dialogs() {
  const settings = useStore((s) => s.settingsPage !== null);
  return settings ? (
    <SettingsDialog>
      <Dialog />
    </SettingsDialog>
  ) : (
    <>
      <SettingsDialog />
      <Dialog />
    </>
  );
}

function Dialog() {
  const dialog = useStore((s) => s.dialog);
  switch (dialog?.kind) {
    case "palette":
      return <Palette />;
    case "launcher":
      return <Launcher planeId={dialog.planeId} />;
    case "create":
      return (
        <CreatePlaneDialog
          initial={dialog.initial}
          failure={dialog.failure}
          duplicateOf={dialog.duplicateOf}
          host={dialog.host}
        />
      );
    case "createLog":
      return <CreateLogDialog planeId={dialog.planeId} />;
    case "confirmClose":
      return <ConfirmCloseDialog sessionId={dialog.sessionId} processName={dialog.processName} />;
    case "daemonInfo":
      return <DaemonInfoDialog host={dialog.host} info={dialog.info} />;
    case "confirmRestart":
      return (
        <ConfirmRestartDialog
          host={dialog.host}
          sessions={dialog.sessions}
          update={dialog.update}
        />
      );
    default:
      return null;
  }
}

/** A store dialog: open while it is the store's, closed by Escape, the backdrop or `closeDialog`. */
function Modal({
  title,
  wide = false,
  initialFocus,
  children,
}: {
  title: string;
  wide?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <UiDialog open onOpenChange={(open) => !open && closeDialog()}>
      <DialogContent size={wide ? "wide" : "default"} initialFocus={initialFocus}>
        <DialogBody className="select-text">
          <DialogTitle>{title}</DialogTitle>
          {children}
        </DialogBody>
      </DialogContent>
    </UiDialog>
  );
}

function ConfirmCloseDialog({
  sessionId,
  processName,
}: {
  sessionId: number;
  processName: string;
}) {
  // Enter confirms, like a native sheet.
  const close = useRef<HTMLButtonElement>(null);
  return (
    <Modal title="Close session?" initialFocus={close}>
      <DialogDescription>
        <code className="font-mono">{processName}</code> is still running.
      </DialogDescription>
      <DialogFooter>
        <Button onClick={closeDialog}>Cancel</Button>
        <Button ref={close} variant="primary" onClick={() => void closeSession(sessionId)}>
          Close
        </Button>
      </DialogFooter>
    </Modal>
  );
}

function ConfirmRestartDialog({
  host,
  sessions,
  update,
}: {
  host: string;
  sessions: RestartSession[];
  update: boolean;
}) {
  const all = useStore((s) => s.sessions);
  const unsaved = useStore((s) => toOps(s.hosts[host]?.edits ?? {}).length);
  const count = sessions.length === 1 ? "1 session" : `${sessions.length} sessions`;
  const title = update ? `Update restarts ${count}` : "Restart the session daemon?";
  return (
    <Modal title={title}>
      <DialogDescription>
        Every session's processes end. Sessions come back as fresh shells in their planes, and
        agents resume their conversations.
      </DialogDescription>
      <ul
        aria-label="Running sessions"
        className="m-0 flex max-h-40 list-none flex-col overflow-auto rounded-md border p-0 text-sm"
      >
        {sessions.map(({ id, busy }) => {
          const session = all[id];
          return (
            <li
              key={id}
              data-busy={busy !== null}
              className="flex items-center gap-2 border-b px-3 py-1 last:border-b-0 data-[busy=true]:bg-warning-bg"
            >
              <span className="truncate">{session ? sessionTitle(session) : `Session ${id}`}</span>
              <span className="truncate text-muted-foreground">
                {session && planeName(session.planeId)}
              </span>
              {busy !== null && (
                <span className="ml-auto shrink-0 font-mono text-xs text-warning">{busy}</span>
              )}
            </li>
          );
        })}
      </ul>
      {unsaved > 0 && (
        <p className="m-0 text-sm text-warning">
          {unsaved === 1 ? "1 unsaved change won't" : `${unsaved} unsaved changes won't`} be
          applied: save them first, or they stay in the draft.
        </p>
      )}
      <DialogFooter>
        <Button onClick={closeDialog}>Cancel</Button>
        <Button variant="primary" onClick={() => void restartDaemon(host, update)}>
          {update ? "Update" : `Restart ${count}`}
        </Button>
      </DialogFooter>
    </Modal>
  );
}

function CreateLogDialog({ planeId }: { planeId: string }) {
  const log = useStore((s) => s.creates[planeId]?.log ?? "");
  return (
    <Modal title={`Post-create log for ${planeName(planeId)}`} wide>
      <LogView text={log} className="h-[50vh] flex-none" />
      <DialogFooter>
        <Button onClick={closeDialog}>Close</Button>
      </DialogFooter>
    </Modal>
  );
}

function DaemonInfoDialog({ host, info }: { host: string; info: DaemonInfo | null }) {
  const status = useStore((s) => daemonOf(s, host));
  const rows: [string, string | number | null | undefined][] = [
    ["Gateway", info?.gateway],
    ["Process id", info?.pid],
    ["Executable", info?.executable],
    ["Bundled gateway", info?.bundled],
    ["Socket", info?.socket],
    ["Log", info?.log],
  ];
  return (
    <Modal title="Session daemon" wide>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="m-0 font-mono wrap-anywhere">{value ?? "unknown"}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-muted-foreground">Status</p>
      <LogView text={JSON.stringify(status, null, 2)} className="max-h-40 flex-none" />
      <p className="m-0 text-muted-foreground">Last hello reply</p>
      <LogView text={info?.hello ?? "No hello reply yet."} className="max-h-30 flex-none" />
      <p className="m-0 text-muted-foreground">Last gateway.hello reply</p>
      <LogView
        text={info?.gatewayHello ?? "No gateway.hello reply yet."}
        className="max-h-30 flex-none"
      />
      <DialogFooter>
        <Button onClick={closeDialog}>Close</Button>
      </DialogFooter>
    </Modal>
  );
}
