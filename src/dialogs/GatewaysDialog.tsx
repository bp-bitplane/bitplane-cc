import { StatusDot } from "@bitplane/ui/patterns";
import { type FormEvent, useEffect, useState } from "react";
import type { GatewayView } from "../ipc";
import {
  closeDialog,
  removeGateway,
  retryGateway,
  revealGatewayConfig,
  setGateway,
  useStore,
} from "../store/store";
import styles from "./GatewaysDialog.module.css";
import { DialogActions, Modal } from "./Modal";

/**
 * The gateways cc connects to: cc's own, which is always listed, and the
 * ones the user added. cc never starts or stops a gateway it didn't start.
 */
export function GatewaysDialog() {
  const gateways = useStore((s) => s.gateways);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const own = gateways.find((gateway) => gateway.own);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await setGateway(url, name.trim() || null);
      setUrl("");
      setName("");
      setError(null);
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <Modal label="Gateways" onClose={closeDialog} wide>
      <div className={styles.body}>
        <h3>Gateways</h3>
        <ul className={styles.list} aria-label="Gateways">
          {gateways.map((gateway) => (
            <GatewayRow key={gateway.url} gateway={gateway} />
          ))}
        </ul>
        <form className={styles.add} onSubmit={add} aria-label="Add a gateway">
          <input
            aria-label="Gateway URL"
            placeholder="http://server:7420"
            value={url}
            spellCheck={false}
            autoCapitalize="off"
            onChange={(e) => setUrl(e.target.value)}
          />
          <input
            aria-label="Gateway name"
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" disabled={url.trim() === ""}>
            Add
          </button>
        </form>
        {error && <p className={styles.error}>{error}</p>}
        <p className={styles.hint}>
          Hosts come from each gateway's <code>config.toml</code>, read when the gateway starts.
          {own?.configPath && (
            <>
              {" "}
              This computer's is <code>{own.configPath}</code>{" "}
              <button
                type="button"
                className={styles.link}
                onClick={() => void revealGatewayConfig()}
              >
                Reveal
              </button>
            </>
          )}
        </p>
        <DialogActions>
          <button type="button" onClick={closeDialog}>
            Close
          </button>
        </DialogActions>
      </div>
    </Modal>
  );
}

function GatewayRow({ gateway }: { gateway: GatewayView }) {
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
  const remove = async () => {
    try {
      await removeGateway(gateway.url);
    } catch (err) {
      setError(String(err));
    }
  };
  const status = gateway.status;
  return (
    <li className={styles.row} aria-label={gateway.name}>
      <div className={styles.rowTop}>
        <StatusDot
          state={
            status.kind === "connected"
              ? "ready"
              : status.kind === "failed"
                ? "unreachable"
                : "connecting"
          }
        />
        <input
          className={styles.name}
          aria-label={`Name of ${gateway.url}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void rename()}
          onKeyDown={(e) => e.key === "Enter" && void rename()}
        />
        <span className={styles.url}>{gateway.url}</span>
        {gateway.own ? (
          <span className={styles.muted} title="cc starts this gateway itself">
            this computer
          </span>
        ) : (
          <button type="button" onClick={() => void remove()}>
            Remove
          </button>
        )}
      </div>
      <div className={styles.status}>
        {status.kind === "connected" && (
          <>
            bpg-server {status.version} · {gateway.hosts.length}{" "}
            {gateway.hosts.length === 1 ? "host" : "hosts"}
          </>
        )}
        {status.kind === "connecting" && "Connecting…"}
        {status.kind === "failed" && (
          <span className={styles.error}>
            {status.message}{" "}
            <button
              type="button"
              className={styles.link}
              onClick={() => void retryGateway(gateway.url)}
            >
              Retry
            </button>
          </span>
        )}
      </div>
      {error && <p className={styles.error}>{error}</p>}
    </li>
  );
}
