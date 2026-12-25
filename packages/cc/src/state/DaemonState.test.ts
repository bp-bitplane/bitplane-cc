// @vitest-environment node
import { Effect, Fiber, Stream, SubscriptionRef } from "effect";
import { FakeWebSocket, run } from "../test/fakeWebSocket";
import { type DaemonStateData, makeDaemonState } from "./DaemonState";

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

it("lists no agents from a daemon without the agent module", async () => {
  const data = await run(
    Effect.gen(function* () {
      const { ref, ws } = yield* connect();
      yield* replyTo(ws, "session.list", { sessions: [session("s1")] });
      yield* errorTo(ws, "agent.list", { code: -32601, message: "method not found" });
      yield* errorTo(ws, "plane.list", { code: -32601, message: "method not found" });
      return yield* until(ref, (d) => d.sessions !== undefined && d.kinds !== undefined);
    }),
  );

  expect(data.sessions?.size).toBe(1);
  expect(data.kinds?.size).toBe(0);
  expect(data.planes).toBeUndefined();
});

it("opens a session on the connected daemon", async () => {
  const { opened, request } = await run(
    Effect.gen(function* () {
      const { state, ws } = yield* connect();
      yield* replyTo(ws, "session.list", { sessions: [] });
      yield* replyTo(ws, "agent.list", { agents: [], kinds: [CLAUDE] });
      yield* replyTo(ws, "plane.list", planes("feat"));
      yield* until(state.ref, (d) => d.kinds !== undefined);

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

it("follows the planes, a change in flight winning over the list", async () => {
  const data = await run(
    Effect.gen(function* () {
      const { ref, ws } = yield* connect();
      yield* replyTo(ws, "session.list", { sessions: [] });
      yield* replyTo(ws, "agent.list", { agents: [], kinds: [] });
      ws.receive(event("plane.changed", planes("new")));
      yield* Effect.sleep("20 millis");
      yield* replyTo(ws, "plane.list", planes("old"));
      yield* until(ref, (d) => d.planes?.planes[0]?.id === "new");

      ws.receive(event("plane.changed", planes("new", "next")));
      return yield* until(ref, (d) => d.planes?.planes.length === 2);
    }),
  );

  expect(data.planes?.planes.map((p) => p.id)).toEqual(["new", "next"]);
});

// A daemon state on a fresh socket, past the hello.
const connect = () =>
  Effect.gen(function* () {
    const count = FakeWebSocket.opened.length;
    const state = yield* makeDaemonState("box");
    const ws = yield* FakeWebSocket.next(count);
    yield* ws.reply(0, HELLO);
    return { state, ref: state.ref, ws };
  });

const event = (method: string, params: unknown) => ({ jsonrpc: "2.0", method, params });

// Waits for the request of `method`, as the calls run concurrently.
const requestOf = (ws: FakeWebSocket, method: string) =>
  Effect.gen(function* () {
    for (let index = 0; ; index++) {
      const request = yield* ws.request(index);
      if (request.method === method) return index;
    }
  });

const replyTo = (ws: FakeWebSocket, method: string, result: unknown) =>
  Effect.flatMap(requestOf(ws, method), (index) => ws.reply(index, result));

const errorTo = (ws: FakeWebSocket, method: string, error: { code: number; message: string }) =>
  Effect.flatMap(requestOf(ws, method), (index) => ws.replyError(index, error));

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
