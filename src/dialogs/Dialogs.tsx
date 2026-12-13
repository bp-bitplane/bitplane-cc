import { CreatePlaneDialog } from "../create-plane/CreatePlaneDialog";
import { Log } from "../create-plane/CreateProgress";
import type { DaemonInfo } from "../ipc";
import { toOps } from "../settings/draft";
import { SettingsDialog } from "../settings/SettingsDialog";
import { sessionTitle } from "../store/selectors";
import { LOCAL_HOST, restartDaemon } from "../store/settings";
import {
  closeDialog,
  closeSession,
  deferDaemonUpdate,
  type RestartSession,
  updateDaemonNow,
  useStore,
} from "../store/store";
import styles from "./Dialogs.module.css";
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
      return <DaemonInfoDialog info={dialog.info} />;
    case "confirmUpdate":
      return <ConfirmUpdateDialog busy={dialog.busy} />;
    case "confirmRestart":
      return <ConfirmRestartDialog sessions={dialog.sessions} />;
    default:
      return null;
  }
}

function ConfirmUpdateDialog({ busy }: { busy: number }) {
  const sessions = busy === 1 ? "1 session" : `${busy} sessions`;
  return (
    <Modal label={`Update restarts ${sessions}`} onClose={deferDaemonUpdate}>
      <div className={styles.body}>
        <h3>Update restarts {sessions}</h3>
        <p>
          This version of cc comes with a newer session daemon. Switching to it restarts every
          session, ending what runs in the busy ones; agents resume their conversations.
        </p>
        <DialogActions>
          <button type="button" onClick={deferDaemonUpdate}>
            Later
          </button>
          <button
            type="button"
            className="primary"
            // biome-ignore lint/a11y/noAutofocus: Enter confirms, like a native sheet
            autoFocus
            onClick={() => void updateDaemonNow()}
          >
            Restart now
          </button>
        </DialogActions>
      </div>
    </Modal>
  );
}

function ConfirmRestartDialog({ sessions }: { sessions: RestartSession[] }) {
  const all = useStore((s) => s.sessions);
  const unsaved = useStore((s) => toOps(s.hosts[LOCAL_HOST]?.edits ?? {}).length);
  const count = sessions.length === 1 ? "1 session" : `${sessions.length} sessions`;
  return (
    <Modal label="Restart the session daemon?" onClose={closeDialog}>
      <div className={styles.body}>
        <h3>Restart the session daemon?</h3>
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
                <span className="muted">{session?.planeId}</span>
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
          <button type="button" className="primary" onClick={() => void restartDaemon()}>
            Restart {count}
          </button>
        </DialogActions>
      </div>
    </Modal>
  );
}

function CreateLogDialog({ planeId }: { planeId: string }) {
  const log = useStore((s) => s.creates[planeId]?.log ?? "");
  return (
    <Modal label={`bp create ${planeId} log`} onClose={closeDialog} wide>
      <div className={styles.body}>
        <h3>Post-create log for {planeId}</h3>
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

function DaemonInfoDialog({ info }: { info: DaemonInfo | null }) {
  const status = useStore((s) => s.daemon);
  const rows: [string, string | number | null | undefined][] = [
    ["Process id", info?.pid],
    ["Executable", info?.executable],
    ["Bundled", info?.bundled],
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
        <DialogActions>
          <button type="button" onClick={closeDialog}>
            Close
          </button>
        </DialogActions>
      </div>
    </Modal>
  );
}
