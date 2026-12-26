// @vitest-environment node
import { Effect, Fiber, Stream, SubscriptionRef } from "effect";
import { TestClock } from "effect/testing";
import { UnknownSession } from "../clients/rpcMethods";
import { SHELL, withEdit } from "../settings/host/draft";
import { FakeWebSocket, run } from "../test/fakeWebSocket";
import { settingsReply } from "../test/settingsData";
import { type DaemonStateData, makeDaemonState, NotConnected } from "./DaemonState";

const DOC = { terminal: { shell: "/bin/zsh" } };

const HELLO = {
  protocolVersion: 1,
  daemon: { name: "bitplane-sessiond", version: "0.1.0", instance: "d-1" },
  capabilities: [{ module: "session", available: true }],
};

const session = (id: string, seq = 1) => ({
  id,
  root: "/work",
  attachments: 0,
  seq,
  size: { cols: 80, rows: 24 },
  status: { state: "running" },
});

const agent = (agentSession: string) => ({
  agentSession,
  cwd: "/work",
  kind: "claude",
  state: { kind: "exited" },
  tracking: "hooks",
});

const CLAUDE = { kind: "claude", available: true };

const job = (id: string, state: string) => ({
  id,
  kind: "plane.create",
  detail: {},
  startedAt: 1,
  startedBy: { name: "bitplane-cc", version: "0.9.0" },
  status: { state },
});

const planes = (...ids: string[]) => ({
  planes: ids.map((id) => ({
    id,
    kind: "plane",
    root: `/planes/${id}`,
    findings: [],
    members: [],
  })),
  planesDir: "/planes",
  planesDirExists: true,
  refreshedAt: 1,
});

it("loads the sessions, agents and kinds, then follows their events", async () => {
  const data = await run(
    Effect.gen(function* () {
      const { ref, ws } = yield* connect();
      yield* replyTo(ws, "session.list", { sessions: [session("s1")] });
      yield* replyTo(ws, "agent.list", { agents: [agent("a1")], kinds: [CLAUDE] });
      yield* replyTo(ws, "job.list", { jobs: [] });
      yield* replyTo(ws, "plane.list", planes("feat"));
      yield* until(ref, (d) => d.sessions?.size === 1 && d.kinds?.size === 1);

      ws.receive(event("session.changed", { session: session("s2", 2) }));
      ws.receive(event("session.removed", { session: "s1" }));
      ws.receive(event("agent.removed", { agentSession: "a1" }));
      ws.receive(event("agent.kind.changed", { kind: "claude", available: false, error: "gone" }));
      return yield* until(ref, (d) => d.kinds?.get("claude")?.available === false);
    }),
  );

  expect([...(data.sessions?.keys() ?? [])]).toEqual(["s2"]);
  expect(data.agents?.size).toBe(0);
  expect(data.kinds?.get("claude")).toEqual({ kind: "claude", available: false, error: "gone" });
});

it("keeps what an event said while the list was in flight", async () => {
  const data = await run(
    Effect.gen(function* () {
      const { ref, ws } = yield* connect();
      yield* replyTo(ws, "agent.list", { agents: [], kinds: [] });
      yield* replyTo(ws, "job.list", { jobs: [] });
      yield* replyTo(ws, "plane.list", planes("feat"));
      ws.receive(event("session.removed", { session: "s1" }));
      ws.receive(event("session.changed", { session: { ...session("s2"), name: "new" } }));
      // Lets the events through before the list's reply.
      yield* Effect.sleep("20 millis");
      yield* replyTo(ws, "session.list", { sessions: [session("s1"), session("s2")] });
      return yield* until(ref, (d) => d.sessions !== undefined);
    }),
  );

  expect([...(data.sessions?.values() ?? [])]).toMatchObject([{ id: "s2", name: "new" }]);
});

it("keeps the hello while connected", async () => {
  const { connected, dropped } = await run(
    Effect.gen(function* () {
      const { ref, ws } = yield* connect();
      const connected = yield* until(ref, (d) => d.hello !== undefined);
      ws.drop();
      const dropped = yield* until(ref, (d) => d.hello === undefined);
      return { connected, dropped };
    }),
  );

  expect(connected.hello?.daemon).toMatchObject(HELLO.daemon);
  expect(dropped.hello).toBeUndefined();
});

it("reconnects at once on retryNow instead of waiting out the backoff", async () => {
  const sockets = await run(
    Effect.gen(function* () {
      const count = FakeWebSocket.opened.length;
      const state = yield* makeDaemonState("box");
      const ws = yield* FakeWebSocket.next(count);
      yield* ws.replyError(0, { code: -32000, message: "not now" });
      yield* settle;
      const failed = FakeWebSocket.opened.length - count;
      yield* state.retryNow;
      yield* FakeWebSocket.next(count + 1);
      return [failed, FakeWebSocket.opened.length - count];
    }).pipe(Effect.provide(TestClock.layer())),
  );

  // The test clock never moves, so only retryNow can open the second socket.
  expect(sockets).toEqual([1, 2]);
});

it("lists no agents, and no planes, from a daemon without their modules", async () => {
  const data = await run(
    Effect.gen(function* () {
      const { ref, ws } = yield* connect();
      yield* replyTo(ws, "session.list", { sessions: [session("s1")] });
      yield* errorTo(ws, "agent.list", { code: -32601, message: "method not found" });
      yield* replyTo(ws, "job.list", { jobs: [] });
      yield* errorTo(ws, "plane.list", { code: -32601, message: "method not found" });
      return yield* until(ref, (d) => d.sessions !== undefined && d.kinds !== undefined);
    }),
  );

  expect(data.sessions?.size).toBe(1);
  expect(data.kinds?.size).toBe(0);
  expect(data.planes).toEqual({ kind: "unavailable", reason: "method not found" });
});

it("says why the plane module is unavailable without listing the planes", async () => {
  const { data, methods } = await run(
    Effect.gen(function* () {
      const { ref, ws } = yield* connect({
        ...HELLO,
        capabilities: [{ module: "plane", available: false, reason: "install bp" }],
      });
      yield* replyTo(ws, "session.list", { sessions: [] });
      yield* replyTo(ws, "agent.list", { agents: [], kinds: [] });
      yield* replyTo(ws, "job.list", { jobs: [] });
      const data = yield* until(ref, (d) => d.planes !== undefined);
      return { data, methods: ws.sent.map((m) => JSON.parse(m).method) };
    }),
  );

  expect(data.planes).toEqual({ kind: "unavailable", reason: "install bp" });
  expect(methods).not.toContain("plane.list");
});

it("opens a session on the connected daemon", async () => {
  const { opened, request } = await run(
    Effect.gen(function* () {
      const { state, ws } = yield* loaded();
      const open = yield* Effect.forkChild(
        state.openSession({ root: "/work", plane: "feat", agent: { kind: "claude" } }),
      );
      const request = yield* replyTo(ws, "session.open", { session: session("s9") });
      return { opened: yield* Fiber.join(open), request };
    }),
  );

  expect(request.params).toEqual({ root: "/work", plane: "feat", agent: { kind: "claude" } });
  expect(opened.id).toBe("s9");
});

it("fails a rename of a session the daemon doesn't have", async () => {
  const error = await run(
    Effect.gen(function* () {
      const { state, ws } = yield* loaded();
      const rename = yield* Effect.forkChild(
        Effect.flip(state.renameSession({ session: "s9", name: "tests" })),
      );
      yield* errorTo(ws, "session.rename", {
        code: -32000,
        message: "unknown session",
        data: { code: "UNKNOWN_SESSION" },
      });
      return yield* Fiber.join(rename);
    }),
  );

  expect(error).toBeInstanceOf(UnknownSession);
});

it("points the page at the field whose op the daemon refused", async () => {
  const page = await run(
    Effect.gen(function* () {
      const { state, ws } = yield* loaded();
      const host = state.hostSettings;
      const load = yield* Effect.forkChild(host.load);
      yield* replyTo(ws, "settings.get", settingsReply(DOC, { revision: "r1" }));
      yield* Fiber.join(load);
      yield* host.setEdits(withEdit(DOC, {}, SHELL, "/bin/fish"));
      const save = yield* Effect.forkChild(host.save);
      yield* errorTo(ws, "settings.set", {
        code: -32602,
        message: "shell must be absolute",
        data: { code: "SETTINGS_INVALID", detail: { op: 0 } },
      });
      yield* Fiber.join(save);
      return yield* SubscriptionRef.get(host.ref);
    }),
  );

  expect(page.invalid).toEqual({ path: SHELL, message: "shell must be absolute" });
});

it("fails an action while the daemon isn't connected", async () => {
  const error = await run(
    Effect.gen(function* () {
      const state = yield* makeDaemonState("box");
      return yield* Effect.flip(state.closeSession({ session: "s1" }));
    }),
  );

  expect(error).toEqual(new NotConnected({ hostId: "box" }));
});

it("follows the planes, a change in flight winning over the list", async () => {
  const data = await run(
    Effect.gen(function* () {
      const { ref, ws } = yield* connect();
      yield* replyTo(ws, "session.list", { sessions: [] });
      yield* replyTo(ws, "agent.list", { agents: [], kinds: [] });
      yield* replyTo(ws, "job.list", { jobs: [] });
      ws.receive(event("plane.changed", planes("new")));
      yield* Effect.sleep("20 millis");
      yield* replyTo(ws, "plane.list", planes("old"));
      yield* until(ref, (d) => planeIds(d) === "new");

      ws.receive(event("plane.changed", planes("new", "next")));
      return yield* until(ref, (d) => planeIds(d) === "new,next");
    }),
  );

  expect(data.planes).toMatchObject({ kind: "listed", model: { planesDir: "/planes" } });
});

it("loads the jobs and follows them, a change in flight winning over the list", async () => {
  const data = await run(
    Effect.gen(function* () {
      const { ref, ws } = yield* connect();
      yield* replyTo(ws, "session.list", { sessions: [] });
      yield* replyTo(ws, "agent.list", { agents: [], kinds: [] });
      yield* replyTo(ws, "plane.list", planes());
      ws.receive(event("job.changed", { job: job("j1", "succeeded") }));
      yield* Effect.sleep("20 millis");
      yield* replyTo(ws, "job.list", { jobs: [job("j1", "running"), job("j2", "running")] });
      yield* until(ref, (d) => d.jobs !== undefined);

      ws.receive(event("job.removed", { job: "j2" }));
      return yield* until(ref, (d) => d.jobs?.size === 1);
    }),
  );

  expect([...(data.jobs?.values() ?? [])]).toMatchObject([
    { id: "j1", status: { state: "succeeded" } },
  ]);
});

it("follows the watched job's log, watching it again on each connection", async () => {
  const { log, watches, stopped } = await run(
    Effect.gen(function* () {
      const count = FakeWebSocket.opened.length;
      const state = yield* makeDaemonState("box");
      // Before the daemon is connected: the connection watches it once up.
      yield* state.watchJob("j1");
      const ws = yield* FakeWebSocket.next(count);
      yield* ws.reply(0, HELLO);
      yield* replyTo(ws, "job.watch", {});
      ws.receive(event("job.log", { job: "j1", lines: ["fetching"], dropped: 2 }));
      ws.receive(event("job.log", { job: "j9", lines: ["other"] }));
      ws.receive(event("job.log", { job: "j1", lines: ["done"] }));
      const log = (yield* until(state.ref, (d) => d.jobLog?.lines.length === 2)).jobLog;

      const stop = yield* Effect.forkChild(state.watchJob(null));
      yield* replyTo(ws, "job.watch", {}, 1);
      yield* Fiber.join(stop);
      const stopped = (yield* SubscriptionRef.get(state.ref)).jobLog;
      const watches = ws.sent
        .map((m) => JSON.parse(m))
        .filter((m) => m.method === "job.watch")
        .map((m) => m.params);
      return { log, watches, stopped };
    }),
  );

  expect(log).toEqual({ job: "j1", lines: ["fetching", "done"], dropped: 2 });
  expect(watches).toEqual([{ jobs: ["j1"] }, { jobs: [] }]);
  expect(stopped).toBeUndefined();
});

// A daemon state on a fresh socket, past the hello.
const connect = (hello: unknown = HELLO) =>
  Effect.gen(function* () {
    const count = FakeWebSocket.opened.length;
    const state = yield* makeDaemonState("box");
    const ws = yield* FakeWebSocket.next(count);
    yield* ws.reply(0, hello);
    return { state, ref: state.ref, ws };
  });

// A daemon state past its first lists.
const loaded = () =>
  Effect.gen(function* () {
    const connected = yield* connect();
    const { ws, ref } = connected;
    yield* replyTo(ws, "session.list", { sessions: [] });
    yield* replyTo(ws, "agent.list", { agents: [], kinds: [CLAUDE] });
    yield* replyTo(ws, "job.list", { jobs: [] });
    yield* replyTo(ws, "plane.list", planes("feat"));
    yield* until(ref, (d) => d.planes !== undefined && d.jobs !== undefined);
    return connected;
  });

// Lets every fiber run until it waits on the clock or a socket.
const settle = Effect.repeat(Effect.yieldNow, { times: 50 });

const planeIds = (data: DaemonStateData) =>
  data.planes?.kind === "listed" ? data.planes.model.planes.map((p) => p.id).join(",") : undefined;

const event = (method: string, params: unknown) => ({ jsonrpc: "2.0", method, params });

// Waits for the `nth` request of `method` (from 0), as the calls run concurrently.
const requestOf = (ws: FakeWebSocket, method: string, nth = 0) =>
  Effect.gen(function* () {
    for (let index = 0, seen = 0; ; index++) {
      const request = yield* ws.request(index);
      if (request.method === method && seen++ === nth) return index;
    }
  });

const replyTo = (ws: FakeWebSocket, method: string, result: unknown, nth = 0) =>
  Effect.flatMap(requestOf(ws, method, nth), (index) => ws.reply(index, result));

const errorTo = (
  ws: FakeWebSocket,
  method: string,
  error: { code: number; message: string; data?: unknown },
) => Effect.flatMap(requestOf(ws, method), (index) => ws.replyError(index, error));

const until = (
  ref: SubscriptionRef.SubscriptionRef<DaemonStateData>,
  done: (data: DaemonStateData) => boolean,
) =>
  SubscriptionRef.changes(ref).pipe(
    Stream.filter(done),
    Stream.runHead,
    Effect.map((data) => data.pipe((o) => (o._tag === "Some" ? o.value : undefined))),
    Effect.flatMap((data) => (data ? Effect.succeed(data) : Effect.die("no state"))),
  );
