import { cn } from "@bitplane/ui";
import type { GhosttyCore } from "@wterm/ghostty";
import { Terminal, type TerminalHandle } from "@wterm/react";
import { Effect } from "effect";
import { useEffect, useRef, useState } from "react";
import type { Attachments } from "../../backend/state/Attachments";
import type { Platform } from "../keymap";
import { openClickedLink } from "./links";
import { disposeTerminal, terminalCore } from "./registry";
import { sinkOf } from "./sink";
import styles from "./TerminalStack.module.css";

export interface ShownSession {
  readonly hostId: string;
  readonly session: string;
}

// Hidden terminals keep parsing with rendering paused, so titles, bells and replies still arrive.
// A host missing from `live` hasn't loaded its sessions, so its terminals stay.
export function TerminalStack({
  shown,
  live,
  attachments,
  platform,
  onOpenUrl,
}: {
  shown: ShownSession | null;
  live: ReadonlyMap<string, ReadonlySet<string>>;
  attachments: ReadonlyMap<string, Attachments | undefined>;
  platform: Platform;
  onOpenUrl?: (url: string) => void;
}) {
  const [visited, setVisited] = useState<readonly ShownSession[]>([]);
  const kept = visited.filter((v) => live.get(v.hostId)?.has(v.session) ?? true);
  const shownKey = shown && keyOf(shown);
  const next = shown && !kept.some((v) => keyOf(v) === shownKey) ? [...kept, shown] : kept;
  if (next.length !== visited.length || next.some((v, i) => v !== visited[i])) setVisited(next);
  useDisposeGone(next);

  return (
    <div
      className="absolute inset-0"
      style={{ "--cc-font-size": `${FONT_SIZE}px` } as React.CSSProperties}
    >
      {next.map((session) => (
        <TerminalPane
          key={keyOf(session)}
          session={session}
          attachments={attachments.get(session.hostId)}
          visible={keyOf(session) === shownKey}
          platform={platform}
          onOpenUrl={onOpenUrl}
        />
      ))}
    </div>
  );
}

function TerminalPane({
  session,
  attachments,
  visible,
  platform,
  onOpenUrl,
}: {
  session: ShownSession;
  attachments: Attachments | undefined;
  visible: boolean;
  platform: Platform;
  onOpenUrl?: (url: string) => void;
}) {
  const key = keyOf(session);
  const core = useCore(key);
  const ref = useRef<TerminalHandle>(null);
  const [ready, setReady] = useState(false);
  // The latest size, so attaching again for a new daemon state opens at it.
  const size = useRef({ cols: 0, rows: 0 });
  const id = session.session;

  useEffect(() => {
    if (visible && core) ref.current?.focus();
  }, [visible, core]);

  useEffect(() => {
    const handle = ref.current;
    if (!ready || !attachments || !handle) return;
    const { cols, rows } = size.current;
    const release = Effect.runPromise(attachments.attach(id, sinkOf(handle), cols, rows));
    return () => {
      void release.then((run) => Effect.runFork(run));
    };
  }, [ready, attachments, id]);

  return (
    <section
      className={cn(
        "absolute inset-0 flex flex-col bg-background",
        visible ? "visible z-1" : "invisible",
        styles.pane,
      )}
      aria-hidden={!visible}
      data-session={key}
      onClickCapture={(event) => openClickedLink(event, core, platform, onOpenUrl)}
    >
      {core && (
        <Terminal
          ref={ref}
          core={core}
          autoResize
          renderingPaused={!visible}
          className="flex-1"
          onData={(data) => {
            if (attachments) Effect.runFork(attachments.input(id, encoder.encode(data)));
          }}
          onResize={(cols, rows) => {
            size.current = { cols, rows };
            if (attachments) Effect.runFork(attachments.resize(id, cols, rows));
          }}
          onReady={(term) => {
            size.current = { cols: term.cols, rows: term.rows };
            setReady(true);
            if (visible) ref.current?.focus();
          }}
          onError={(error) => console.error(`terminal ${key}:`, error)}
        />
      )}
    </section>
  );
}

const keyOf = (session: { readonly hostId: string; readonly session: string }) =>
  `${session.hostId}/${session.session}`;

function useCore(key: string): GhosttyCore | null {
  const [core, setCore] = useState<GhosttyCore | null>(null);
  useEffect(() => {
    let alive = true;
    void terminalCore(key).then((loaded) => {
      if (alive) setCore(loaded);
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return core;
}

// Disposes the cores of terminals that left the stack, after their panes unmount.
function useDisposeGone(sessions: readonly ShownSession[]): void {
  const previous = useRef<Set<string>>(new Set());
  useEffect(() => {
    const current = new Set(sessions.map(keyOf));
    for (const key of previous.current) {
      if (!current.has(key)) disposeTerminal(key);
    }
    previous.current = current;
  }, [sessions]);
}

// Until settings come to the browser cc, the desktop's default.
const FONT_SIZE = 12;

const encoder = new TextEncoder();
