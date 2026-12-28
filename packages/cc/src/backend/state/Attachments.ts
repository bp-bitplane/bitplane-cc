import { Effect, Scope, Stream } from "effect";
import type { DaemonClient, OutputFrame } from "../clients/DaemonClient";

// Where an attachment's frames are drawn: a session's terminal.
export interface TerminalSink {
  readonly reset: () => void;
  readonly write: (data: Uint8Array) => void;
}

// The calls on a daemon connection that attachments use.
export interface AttachmentsClient {
  readonly attachment: Pick<
    DaemonClient["attachment"],
    "open" | "close" | "resize" | "ack" | "input" | "frames" | "error"
  >;
  readonly session: Pick<DaemonClient["session"], "removed">;
}

export type Attachments = Effect.Success<typeof makeAttachments>;

// The attachments of one host's sessions, kept across connections: each
// connection reopens them, and the fresh SNAPSHOT redraws each terminal.
export const makeAttachments = Effect.sync(() => {
  const entries = new Map<string, Entry>();
  let conn: Connection | undefined;

  const open = (session: string, entry: Entry): Effect.Effect<void> => {
    const c = conn;
    if (!c) return Effect.void;
    const token = ++entry.token;
    entry.attachment = undefined;
    entry.pending = [];
    c.opening++;
    const { cols, rows } = entry;
    return c.client.attachment.open({ session, cols, rows }).pipe(
      Effect.flatMap(({ attachment }) => {
        const early = c.early.get(attachment) ?? [];
        c.early.delete(attachment);
        // Released or reopened since, or from a connection that's gone: nobody draws it.
        if (conn !== c || entries.get(session) !== entry || entry.token !== token) {
          return quiet(c.client.attachment.close({ attachment }));
        }
        entry.attachment = attachment;
        entry.written = 0;
        c.byAttachment.set(attachment, session);
        const input = concat(entry.pending ?? []);
        entry.pending = undefined;
        const acks = early.map((frame) => draw(c, entry, frame));
        // Opening isn't activity, so a size the terminal took meanwhile must be sent.
        const resized = entry.cols !== cols || entry.rows !== rows;
        const { cols: newCols, rows: newRows } = entry;
        return Effect.all(
          [
            resized
              ? quiet(c.client.attachment.resize({ attachment, cols: newCols, rows: newRows }))
              : Effect.void,
            input.length > 0 ? quiet(c.client.attachment.input(attachment, input)) : Effect.void,
            ...acks,
          ],
          { discard: true },
        );
      }),
      Effect.catch((error) =>
        Effect.andThen(
          Effect.sync(() => {
            if (entry.token === token) entry.pending = undefined;
          }),
          Effect.logDebug(`Attaching ${session} failed`, error),
        ),
      ),
      Effect.ensuring(
        Effect.sync(() => {
          if (--c.opening === 0) c.early.clear();
        }),
      ),
      Effect.forkIn(c.scope),
      Effect.asVoid,
    );
  };

  // Draws `frame` now, and returns its ack.
  const draw = (c: Connection, entry: Entry, frame: OutputFrame) => {
    if (frame.kind === "snapshot") entry.sink.reset();
    entry.sink.write(frame.data);
    entry.written += frame.data.length;
    return quiet(c.client.attachment.ack({ attachment: frame.attachment, bytes: entry.written }));
  };

  const route = (c: Connection, frame: OutputFrame) => {
    const session = c.byAttachment.get(frame.attachment);
    const entry = session === undefined ? undefined : entries.get(session);
    if (entry && entry.attachment === frame.attachment) return draw(c, entry, frame);
    if (c.opening > 0) {
      // It may belong to an open whose reply hasn't arrived yet.
      const early = c.early.get(frame.attachment) ?? [];
      early.push(frame);
      c.early.set(frame.attachment, early);
    }
    return Effect.void;
  };

  const forget = (session: string) => {
    const entry = entries.get(session);
    if (!entry) return;
    entries.delete(session);
    if (entry.attachment !== undefined) conn?.byAttachment.delete(entry.attachment);
  };

  return {
    // Serves the attachments on `client` until the scope closes, which is the connection ending.
    connect: (client: AttachmentsClient) =>
      Effect.gen(function* () {
        const frames = yield* client.attachment.frames;
        const errors = yield* client.attachment.error;
        const removed = yield* client.session.removed;
        const scope = yield* Scope.Scope;
        const c: Connection = {
          client,
          scope,
          byAttachment: new Map(),
          early: new Map(),
          opening: 0,
        };
        conn = c;
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (conn === c) conn = undefined;
            for (const entry of entries.values()) {
              entry.attachment = undefined;
              entry.pending = undefined;
            }
          }),
        );
        yield* Effect.forkScoped(
          Stream.runForEach(frames, (frame) => Effect.suspend(() => route(c, frame))),
        );
        yield* Effect.forkScoped(
          Stream.runForEach(removed, ({ session }) => Effect.sync(() => forget(session))),
        );
        yield* Effect.forkScoped(
          Stream.runForEach(errors, (error) => {
            const session = c.byAttachment.get(error.attachment);
            const entry = session === undefined ? undefined : entries.get(session);
            if (error.code === "UNKNOWN_ATTACHMENT" && session !== undefined && entry) {
              c.byAttachment.delete(error.attachment);
              return open(session, entry);
            }
            return Effect.logWarning("Attachment error", error);
          }),
        );
        for (const [session, entry] of entries) yield* open(session, entry);
      }),

    // Draws `session` on `sink` from now on; the returned effect releases it.
    attach: (session: string, sink: TerminalSink, cols: number, rows: number) => {
      const entry: Entry = { sink, cols, rows, token: 0, written: 0 };
      return Effect.gen(function* () {
        const previous = entries.get(session);
        if (previous) yield* release(session, previous);
        entries.set(session, entry);
        yield* open(session, entry);
      }).pipe(Effect.as(release(session, entry)));
    },

    // Typed into `session`: held while it opens, dropped while it isn't attached.
    input: (session: string, data: Uint8Array) =>
      Effect.suspend(() => {
        const entry = entries.get(session);
        const c = conn;
        if (!entry || !c) return Effect.void;
        if (entry.pending) {
          entry.pending.push(data);
          return Effect.void;
        }
        if (entry.attachment === undefined) return Effect.void;
        return quiet(c.client.attachment.input(entry.attachment, data));
      }),

    resize: (session: string, cols: number, rows: number) =>
      Effect.suspend(() => {
        const entry = entries.get(session);
        if (!entry) return Effect.void;
        entry.cols = cols;
        entry.rows = rows;
        const c = conn;
        if (!c || entry.attachment === undefined) return Effect.void;
        return quiet(c.client.attachment.resize({ attachment: entry.attachment, cols, rows }));
      }),
  };

  function release(session: string, entry: Entry) {
    return Effect.suspend(() => {
      if (entries.get(session) !== entry) return Effect.void;
      entries.delete(session);
      entry.token++;
      const c = conn;
      const attachment = entry.attachment;
      if (!c || attachment === undefined) return Effect.void;
      c.byAttachment.delete(attachment);
      return Effect.asVoid(
        Effect.forkIn(quiet(c.client.attachment.close({ attachment })), c.scope),
      );
    });
  }
});

interface Entry {
  sink: TerminalSink;
  cols: number;
  rows: number;
  // Bumped by every open and release, so a reply can tell it's stale.
  token: number;
  attachment?: number | undefined;
  // SNAPSHOT and OUTPUT bytes drawn since the attachment opened: what an ack carries.
  written: number;
  // Input typed while the attachment opens; undefined when not opening.
  pending?: Uint8Array[] | undefined;
}

interface Connection {
  client: AttachmentsClient;
  scope: Scope.Scope;
  byAttachment: Map<number, string>;
  // Frames for attachments whose open reply hasn't arrived, kept while any open is in flight.
  early: Map<number, OutputFrame[]>;
  opening: number;
}

const quiet = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.ignore(effect.pipe(Effect.tapError((error) => Effect.logDebug(error))));

const concat = (chunks: Uint8Array[]) => {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
};
