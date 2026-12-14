import type { GhosttyCore } from "@wterm/ghostty";
import { Terminal, type TerminalHandle } from "@wterm/react";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { commands, type SessionInfo } from "../ipc";
import {
  daemonOf,
  hostId,
  hostLabel,
  hostOfPlane,
  hostState,
  isReconnecting,
} from "../store/hosts";
import { findPlane, shownHostId } from "../store/selectors";
import { closeSession, restartSession, sendInput, useStore } from "../store/store";
import { AgentOverlay, agentOverlaid } from "./AgentOverlay";
import { openClickedLink } from "./links";
import { attachTerminal, disposeTerminal, terminalCore } from "./registry";
import styles from "./TerminalStack.module.css";

/**
 * Every session's terminal, stacked. Only `visibleId` paints; the rest keep
 * parsing with rendering paused, so titles, bells and replies still flow.
 */
export function TerminalStack({ visibleId }: { visibleId: number | null }) {
  const sessions = useStore(useShallow((s) => Object.values(s.sessions)));
  const fontSize = useStore((s) => s.fontSize);
  const restarting = useStore((s) => daemonOf(s, shownHostId(s)).kind === "restarting");
  useDisposeClosed(sessions);

  return (
    <div
      className={`${styles.stack} ${restarting ? styles.dimmed : ""}`}
      data-dimmed={restarting || undefined}
      style={{ "--cc-font-size": `${fontSize}px` } as React.CSSProperties}
    >
      {sessions.map((session) => (
        <TerminalPane key={session.id} session={session} visible={session.id === visibleId} />
      ))}
    </div>
  );
}

function TerminalPane({ session, visible }: { session: SessionInfo; visible: boolean }) {
  const core = useCore(session.id);
  const ref = useRef<TerminalHandle>(null);
  const id = session.id;
  const overlaid = agentOverlaid(session);

  useEffect(() => {
    if (visible && core && !overlaid) ref.current?.focus();
  }, [visible, core, overlaid]);

  return (
    <section
      className={`${styles.pane} ${visible ? styles.visible : ""}`}
      aria-hidden={!visible}
      data-session={id}
      onClickCapture={(event) => openClickedLink(event, core)}
    >
      {core && (
        <Terminal
          ref={ref}
          core={core}
          autoResize
          renderingPaused={!visible}
          className={styles.terminal}
          onData={(data) => sendInput(id, data)}
          onResize={(cols, rows) => void commands.ptyResize(id, cols, rows).catch(() => undefined)}
          onReady={(term) => {
            if (ref.current) attachTerminal(id, ref.current, term.cols, term.rows);
            if (visible && !overlaid) ref.current?.focus();
          }}
          onError={(error) => console.error(`terminal ${id}:`, error)}
        />
      )}
      <ReconnectingOverlay planeId={session.planeId} />
      {session.agent !== null ? (
        <AgentOverlay session={session} visible={visible} />
      ) : (
        session.status.kind !== "running" && <ExitedBar session={session} />
      )}
    </section>
  );
}

/**
 * Over a session whose host connection dropped, or whose daemon restarts at
 * cc's request or another client's; input is dropped meanwhile.
 */
function ReconnectingOverlay({ planeId }: { planeId: string }) {
  const host = hostOfPlane(planeId);
  const text = useStore((s) => {
    if (!host) return null;
    const id = hostId(host);
    if (hostState(s, id) === "restarting") {
      return "Restarting daemon…";
    }
    return isReconnecting(s, id) ? `Reconnecting to ${hostLabel(s.gateways, host)}…` : null;
  });
  if (text === null) return null;
  return (
    <div className={styles.reconnecting} role="status">
      {text}
    </div>
  );
}

function ExitedBar({ session }: { session: SessionInfo }) {
  const planeGone = useStore((s) => findPlane(s, session.planeId)?.kind === "gone");
  const gone = planeGone || session.rootGone;
  const failed = session.status.kind === "spawnFailed";
  return (
    <div className={styles.exited} role="status">
      <span className={styles.exitText}>
        {session.status.kind === "exited" && `[process exited with code ${session.status.code}]`}
        {session.status.kind === "spawnFailed" && session.status.error}
      </span>
      <button
        type="button"
        className="primary"
        disabled={gone}
        title={gone ? "The plane is gone" : undefined}
        onClick={() => void restartSession(session.id)}
      >
        {failed ? "Retry" : "Restart"}
      </button>
      <button type="button" onClick={() => void closeSession(session.id)}>
        Close
      </button>
    </div>
  );
}

function useCore(id: number): GhosttyCore | null {
  const [core, setCore] = useState<GhosttyCore | null>(null);
  useEffect(() => {
    let alive = true;
    void terminalCore(id).then((loaded) => {
      if (alive) setCore(loaded);
    });
    return () => {
      alive = false;
    };
  }, [id]);
  return core;
}

/** Dispose cores of sessions that left the mirror, after their pane unmounts. */
function useDisposeClosed(sessions: SessionInfo[]): void {
  const previous = useRef<Set<number>>(new Set());
  useEffect(() => {
    const current = new Set(sessions.map((s) => s.id));
    for (const id of previous.current) {
      if (!current.has(id)) disposeTerminal(id);
    }
    previous.current = current;
  }, [sessions]);
}
