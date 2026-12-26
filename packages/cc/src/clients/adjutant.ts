import type { HelloResult } from "@bitplane/protocol/schema";
import { Effect, Option, Schema } from "effect";
import type { AdjutantRecord } from "../adjutant/record";
import { RpcError } from "./RpcClient";
import type { rpcMethods } from "./rpcMethods";

// The daemon's `adjutant.*` extension, which isn't part of the bitplane protocol.

/** The version of the extension this cc knows, as the daemon's hello names it. */
const CONTRACT = 1;

export const AdjutantSettings = Schema.Struct({
  model: Schema.optionalKey(Schema.String),
  effort: Schema.optionalKey(Schema.String),
  permissionMode: Schema.optionalKey(Schema.String),
});
export type AdjutantSettings = typeof AdjutantSettings.Type;

export const AdjutantSession = Schema.Struct({
  id: Schema.String,
  kind: Schema.String,
  agentSession: Schema.String,
  root: Schema.String,
  plane: Schema.optionalKey(Schema.String),
  /** The start of its first message; null before it. */
  name: Schema.NullOr(Schema.String),
  /** Its place among all tabs, terminals included. */
  seq: Schema.Number,
  lastActiveAt: Schema.Number,
  state: Schema.Literals(["idle", "busy", "waiting"]),
  /** How many commands and sub-agents run in the background. */
  background: Schema.Number,
  settings: AdjutantSettings,
  /** In tokens. */
  context: Schema.optionalKey(Schema.Struct({ used: Schema.Number, max: Schema.Number })),
  /** Lines the agent printed as warnings. */
  notices: Schema.Array(Schema.String),
  /** Why the agent doesn't run. */
  error: Schema.optionalKey(Schema.Struct({ code: Schema.String, message: Schema.String })),
});
export type AdjutantSession = typeof AdjutantSession.Type;

export const PermissionMode = Schema.Struct({
  value: Schema.String,
  label: Schema.String,
  /** The approvals that can be given together with a switch to it: "plan" or "edit". */
  offerWith: Schema.Array(Schema.String),
});
export type PermissionMode = typeof PermissionMode.Type;

/** What there is to choose from; the models and commands are in the agent's own form. */
export const AdjutantOptions = Schema.Struct({
  models: Schema.Unknown,
  efforts: Schema.Array(Schema.String),
  permissionModes: Schema.Array(PermissionMode),
  commands: Schema.Unknown,
});
export type AdjutantOptions = typeof AdjutantOptions.Type;

// What `m` holds is up to each reducer, which leaves out what it can't read.
const Record = Schema.Struct({
  at: Schema.Number,
  from: Schema.Literals(["agent", "client", "daemon"]),
  m: Schema.Unknown,
});

const Changed = Schema.Struct({ session: AdjutantSession });
const Ref = Schema.Struct({ session: Schema.String });
const attached = { attachment: Schema.Number };

const EVENTS = {
  "adjutant.record": Schema.Struct({ ...attached, n: Schema.Number, record: Record }),
  "adjutant.live": Schema.Struct({ ...attached, record: Record }),
  "adjutant.options": Schema.Struct({ ...attached, ...AdjutantOptions.fields }),
};

/** One of adjutant's own errors, such as `TURN_RUNNING`. */
export class AdjutantError extends Schema.TaggedError<AdjutantError>()("AdjutantError", {
  code: Schema.String,
  message: Schema.String,
}) {}

/**
 * Whether cc can use the daemon's adjutant module. `off` without a reason: the daemon has none.
 */
export type AdjutantSupport =
  | { readonly on: true }
  | { readonly on: false; readonly reason?: string };

export function adjutantSupport(hello: HelloResult | undefined): AdjutantSupport {
  const module = hello?.capabilities.find((c) => c.module === "adjutant");
  if (!module) return { on: false };
  if (!module.available) return { on: false, reason: module.reason ?? "unavailable" };
  const contract = (module.info as { contract?: unknown } | null)?.contract;
  return contract === CONTRACT
    ? { on: true }
    : { on: false, reason: "cc and the daemon don't match: update the older one" };
}

export const adjutantMethods = ({ call, events, notify }: Methods) => {
  // Each result is read by its method; the rest answer with an empty object.
  const own = <A, I>(method: string, result: Schema.Codec<A, I>, params?: unknown) =>
    call(method, result, params).pipe(Effect.mapError(ownError));
  const ownVoid = (method: string, params: unknown) =>
    Effect.asVoid(own(method, Schema.Unknown, params));

  return {
    /** The open sessions; `changed` and `removed` follow. */
    watch: own("adjutant.watch", Schema.Struct({ sessions: Schema.Array(AdjutantSession) })),
    open: (params: { root: string; plane?: string; kind: string }) =>
      own("adjutant.open", Changed, params),
    close: (params: { session: string }) => ownVoid("adjutant.close", params),
    send: (params: {
      session: string;
      message: { id: string; text: string };
      settings: AdjutantSettings;
    }) => ownVoid("adjutant.send", params),
    stop: (params: { session: string }) => ownVoid("adjutant.stop", params),
    answer: (params: { session: string; ask: string; answer: unknown }) =>
      ownVoid("adjutant.answer", params),
    attach: (params: { session: string; after: number }) =>
      own("adjutant.attach", Schema.Struct({ ...attached, last: Schema.Number }), params),
    ack: (params: { attachment: number; n: number }) => notify("adjutant.ack", params),
    // `changed` and `removed` in one stream, so their order holds.
    events: events({ "adjutant.changed": Changed, "adjutant.removed": Ref }),
    // What attachments carry, in one stream for the same reason.
    records: events(EVENTS),
  };
};

type Methods = Pick<ReturnType<typeof rpcMethods>, "call" | "events"> & {
  readonly notify: (method: string, params?: unknown) => Effect.Effect<void, unknown>;
};

export const toRecord = (record: typeof Record.Type) => record as AdjutantRecord;

// The protocol's types drop the outer code, which they don't know; the detail names the error.
function ownError<E>(error: E): E | AdjutantError {
  if (!(error instanceof RpcError) || error.data?.code !== "UNKNOWN") return error;
  const detail = Schema.decodeUnknownOption(Schema.Struct({ code: Schema.String }))(
    error.data.detail,
  );
  return Option.match(detail, {
    onNone: () => error,
    onSome: ({ code }) => new AdjutantError({ code, message: error.message }),
  });
}
