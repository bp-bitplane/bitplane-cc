import { CreatePlaneDialog } from "../create-plane/CreatePlaneDialog";
import { Log } from "../create-plane/CreateProgress";
import type { DaemonInfo } from "../ipc";
import { toOps } from "../settings/draft";
import { SettingsDialog } from "../settings/SettingsDialog";
import { daemonOf, planeName } from "../store/hosts";
import { sessionTitle } from "../store/selectors";
import { restartDaemon } from "../store/settings";
import { closeDialog, closeSession, type RestartSession, useStore } from "../store/store";
import styles from "./Dialogs.module.css";
import { GatewaysDialog } from "./GatewaysDialog";
import { Launcher } from "./Launcher";
import { DialogActions, Modal } from "./Modal";
import { Palette } from "./Palette";

/** Settings when open, and whichever dialog the store has open, above it. */
export function Dialogs() {
  return (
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
      return (
        <Modal label="Close session?" onClose={closeDialog}>
          <div className={styles.body}>
            <h3>Close session?</h3>
            <p>
              <code>{dialog.processName}</code> is still running.
            </p>
            <DialogActions>
              <button type="button" onClick={closeDialog}>
                Cancel
              </button>
              <button
                type="button"
                className="primary"
                // biome-ignore lint/a11y/noAutofocus: Enter confirms, like a native sheet
                autoFocus
                onClick={() => void closeSession(dialog.sessionId)}
              >
                Close
              </button>
            </DialogActions>
          </div>
        </Modal>
      );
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
    case "gateways":
      return <GatewaysDialog />;
    default:
      return null;
  }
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
    <Modal label={title} onClose={closeDialog}>
      <div className={styles.body}>
        <h3>{title}</h3>
        <p>
          Every session's processes end. Sessions come back as fresh shells in their planes, and
          agents resume their conversations.
        </p>
        <ul className={styles.sessions} aria-label="Running sessions">
          {sessions.map(({ id, busy }) => {
            const session = all[id];
            return (
              <li key={id} data-busy={busy !== null}>
                <span>{session ? sessionTitle(session) : `Session ${id}`}</span>
                <span className="muted">{session && planeName(session.planeId)}</span>
                {busy !== null && <span className={styles.busy}>{busy}</span>}
              </li>
            );
          })}
        </ul>
        {unsaved > 0 && (
          <p className={styles.warn}>
            {unsaved === 1 ? "1 unsaved change won't" : `${unsaved} unsaved changes won't`} be
            applied: save them first, or they stay in the draft.
          </p>
        )}
        <DialogActions>
          <button type="button" onClick={closeDialog}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => void restartDaemon(host, update)}
          >
            {update ? "Update" : `Restart ${count}`}
          </button>
        </DialogActions>
      </div>
    </Modal>
  );
}

function CreateLogDialog({ planeId }: { planeId: string }) {
  const log = useStore((s) => s.creates[planeId]?.log ?? "");
  return (
    <Modal label={`bp create ${planeName(planeId)} log`} onClose={closeDialog} wide>
      <div className={styles.body}>
        <h3>Post-create log for {planeName(planeId)}</h3>
        <div className={styles.log}>
          <Log text={log} />
        </div>
        <DialogActions>
          <button type="button" onClick={closeDialog}>
            Close
          </button>
        </DialogActions>
      </div>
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
    <Modal label="Session daemon" onClose={closeDialog} wide>
      <div className={styles.body}>
        <h3>Session daemon</h3>
        <dl className={styles.facts}>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <code>{value ?? "unknown"}</code>
              </dd>
            </div>
          ))}
        </dl>
        <p>Status</p>
        <pre className={styles.log}>{JSON.stringify(status, null, 2)}</pre>
        <p>Last hello reply</p>
        <pre className={styles.log}>{info?.hello ?? "No hello reply yet."}</pre>
        <p>Last gateway.hello reply</p>
        <pre className={styles.log}>{info?.gatewayHello ?? "No gateway.hello reply yet."}</pre>
        <DialogActions>
          <button type="button" onClick={closeDialog}>
            Close
          </button>
        </DialogActions>
      </div>
    </Modal>
  );
}
