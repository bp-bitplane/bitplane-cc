import { type Frame, MIN_PROTOCOL_VERSION, PROTOCOL_VERSION } from "@bitplane/protocol";
import {
  AgentKindStatus,
  AgentListResult,
  AgentRef,
  AgentResult,
  type AttachmentAckParams,
  AttachmentError,
  type AttachmentOpenParams,
  AttachmentOpenResult,
  type AttachmentRef,
  type AttachmentResizeParams,
  Blob,
  type DaemonShutdownParams,
  FsChanged,
  FsListResult,
  type FsPathParams,
  type FsReadParams,
  GitRepo,
  type GitShowParams,
  type GitStatusParams,
  GitStatusResult,
  HelloResult,
  JobChanged,
  JobListResult,
  JobLog,
  JobRef,
  type JobWatchParams,
  type PlaneCreateDraftParams,
  type PlaneCreateParams,
  PlaneCreateResult,
  type PlaneDispatchParams,
  PlaneDispatchResult,
  PlaneProjectsResult,
  PlanesModel,
  SessionBusyResult,
  SessionListResult,
  type SessionOpenParams,
  SessionRef,
  type SessionRenameParams,
  SessionResult,
  Settings,
  type SettingsSetParams,
  type WatchParams,
} from "@bitplane/protocol/schema";
import { Effect, Stream } from "effect";
import { adjutantMethods } from "./adjutant";
import { CLIENT } from "./GatewayClient";
import { makeRpcClient } from "./RpcClient";
import { type Params, rpcMethods, tagErrors } from "./rpcMethods";

// A connection to the daemon of gateway host `hostId` that has said hello;
// it closes with its scope.
export const makeDaemonClient = (hostId: string) =>
  Effect.gen(function* () {
    const rpc = yield* makeRpcClient(`/ws/hosts/${encodeURIComponent(hostId)}`);
    const { call, callVoid, event, events } = rpcMethods(rpc);

    const hello = yield* call("hello", HelloResult, {
      protocolVersion: PROTOCOL_VERSION,
      minProtocolVersion: MIN_PROTOCOL_VERSION,
      client: CLIENT,
    });

    return {
      hello,
      closed: rpc.closed,
      adjutant: adjutantMethods({ call, events, notify: rpc.notify }),
      daemon: {
        shutdown: (params: Params<typeof DaemonShutdownParams>) =>
          callVoid("daemon.shutdown", params),
      },
      settings: {
        get: call("settings.get", Settings),
        set: (params: Params<typeof SettingsSetParams>) => call("settings.set", Settings, params),
      },
      job: {
        list: call("job.list", JobListResult),
        watch: (params: Params<typeof JobWatchParams>) => callVoid("job.watch", params),
        cancel: (params: Params<typeof JobRef>) => callVoid("job.cancel", params),
        dismiss: (params: Params<typeof JobRef>) => callVoid("job.dismiss", params),
        changed: event("job.changed", JobChanged),
        removed: event("job.removed", JobRef),
        // `changed` and `removed` in one stream, so their order holds.
        events: events({ "job.changed": JobChanged, "job.removed": JobRef }),
        log: event("job.log", JobLog),
      },
      session: {
        list: call("session.list", SessionListResult),
        open: (params: Params<typeof SessionOpenParams>) =>
          call("session.open", SessionResult, params).pipe(tagErrors("NOT_FOUND", "AGENT_LIVE")),
        close: (params: Params<typeof SessionRef>) =>
          callVoid("session.close", params).pipe(tagErrors("UNKNOWN_SESSION")),
        restart: (params: Params<typeof SessionRef>) =>
          call("session.restart", SessionResult, params).pipe(
            tagErrors("UNKNOWN_SESSION", "ROOT_GONE"),
          ),
        busy: (params: Params<typeof SessionRef>) =>
          call("session.busy", SessionBusyResult, params).pipe(tagErrors("UNKNOWN_SESSION")),
        rename: (params: Params<typeof SessionRenameParams>) =>
          call("session.rename", SessionResult, params).pipe(tagErrors("UNKNOWN_SESSION")),
        changed: event("session.changed", SessionResult),
        removed: event("session.removed", SessionRef),
        // `changed` and `removed` in one stream, so their order holds.
        events: events({ "session.changed": SessionResult, "session.removed": SessionRef }),
      },
      attachment: {
        open: (params: Params<typeof AttachmentOpenParams>) =>
          call("session.attachment.open", AttachmentOpenResult, params).pipe(
            tagErrors("UNKNOWN_SESSION"),
          ),
        close: (params: Params<typeof AttachmentRef>) =>
          callVoid("session.attachment.close", params).pipe(tagErrors("UNKNOWN_ATTACHMENT")),
        resize: (params: Params<typeof AttachmentResizeParams>) =>
          callVoid("session.attachment.resize", params).pipe(tagErrors("UNKNOWN_ATTACHMENT")),
        ack: (params: Params<typeof AttachmentAckParams>) =>
          rpc.notify("session.attachment.ack", params),
        // An INPUT frame; a failure comes back as an `error` event.
        input: (attachment: number, data: Uint8Array) =>
          rpc.send({ kind: "input", attachment, data }),
        // The SNAPSHOT and OUTPUT frames of every attachment on this connection.
        frames: Effect.map(rpc.frames, Stream.filter(isOutput)),
        error: event("session.attachment.error", AttachmentError),
      },
      agent: {
        list: call("agent.list", AgentListResult),
        changed: event("agent.changed", AgentResult),
        removed: event("agent.removed", AgentRef),
        kindChanged: event("agent.kind.changed", AgentKindStatus),
        events: events({
          "agent.changed": AgentResult,
          "agent.removed": AgentRef,
          "agent.kind.changed": AgentKindStatus,
        }),
      },
      fs: {
        list: (params: Params<typeof FsPathParams>) => call("fs.list", FsListResult, params),
        read: (params: Params<typeof FsReadParams>) => call("fs.read", Blob, params),
        watch: (params: Params<typeof WatchParams>) => callVoid("fs.watch", params),
        changed: event("fs.changed", FsChanged),
      },
      git: {
        status: (params: Params<typeof GitStatusParams>) =>
          call("git.status", GitStatusResult, params),
        show: (params: Params<typeof GitShowParams>) => call("git.show", Blob, params),
        watch: (params: Params<typeof WatchParams>) => callVoid("git.watch", params),
        changed: event("git.changed", GitRepo),
      },
      plane: {
        list: call("plane.list", PlanesModel),
        refresh: callVoid("plane.refresh"),
        projects: call("plane.projects", PlaneProjectsResult).pipe(tagErrors("BP_REFUSED")),
        createDraft: (params: Params<typeof PlaneCreateDraftParams>) =>
          callVoid("plane.createDraft", params).pipe(tagErrors("PLANE_EXISTS")),
        create: (params: Params<typeof PlaneCreateParams>) =>
          call("plane.create", PlaneCreateResult, params),
        dispatch: (params: Params<typeof PlaneDispatchParams>) =>
          call("plane.dispatch", PlaneDispatchResult, params).pipe(tagErrors("BP_REFUSED")),
        changed: event("plane.changed", PlanesModel),
      },
    };
  });

export type DaemonClient = Effect.Success<ReturnType<typeof makeDaemonClient>>;

// A frame an attachment draws: a SNAPSHOT or OUTPUT.
export type OutputFrame = Extract<Frame, { kind: "snapshot" | "output" }>;

const isOutput = (frame: Frame): frame is OutputFrame =>
  frame.kind === "snapshot" || frame.kind === "output";
