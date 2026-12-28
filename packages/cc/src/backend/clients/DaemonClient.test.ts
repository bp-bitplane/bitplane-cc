// @vitest-environment node
import { encodeFrame } from "@bitplane/protocol";
import { Effect, Fiber, Stream } from "effect";
import { FakeWebSocket, failureOf, run } from "../../test/fakeWebSocket";
import { makeDaemonClient } from "./DaemonClient";
import { RpcError } from "./RpcClient";
import { AgentLive, BadReply, RootGone } from "./rpcMethods";

const HELLO = {
  protocolVersion: 1,
  daemon: { name: "bitplane-sessiond", version: "0.1.0", instance: "d-1" },
  capabilities: [{ module: "session", available: true }],
};

const SESSION = {
  id: "s1",
  root: "/work",
  attachments: 0,
  seq: 1,
  size: { cols: 80, rows: 24 },
  status: { state: "running" },
};

it("connects to the host's daemon and says hello", async () => {
  const { url, request, daemon } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box one");
      return { url: ws.url, request: yield* ws.request(0), daemon };
    }),
  );

  expect(url).toBe("ws://gateway.test/ws/hosts/box%20one");
  expect(request).toMatchObject({
    method: "hello",
    params: { protocolVersion: 1, minProtocolVersion: 1, client: { name: "bitplane-cc" } },
  });
  expect(daemon.hello).toMatchObject({
    daemon: { name: "bitplane-sessiond", build: null },
    capabilities: [{ module: "session", available: true, reason: null }],
    settings: { warnings: 0 },
  });
});

it("fails to connect when the daemon refuses the hello", async () => {
  const exit = await run(
    Effect.gen(function* () {
      const opened = FakeWebSocket.opened.length;
      const client = yield* Effect.forkChild(makeDaemonClient("box"));
      const ws = yield* FakeWebSocket.next(opened);
      yield* ws.replyError(0, {
        code: -32000,
        message: "no common protocol version",
        data: { code: "VERSION_MISMATCH" },
      });
      return yield* Fiber.await(client);
    }),
  );

  expect(failureOf(exit)).toBeInstanceOf(RpcError);
  expect(failureOf(exit)).toMatchObject({ data: { code: "VERSION_MISMATCH" } });
});

it("opens a session and decodes the daemon's reply", async () => {
  const { request, session } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const open = yield* Effect.forkChild(daemon.session.open({ root: "/work" }));
      const request = yield* ws.reply(1, { session: SESSION });
      return { request, session: yield* Fiber.join(open) };
    }),
  );

  expect(request).toMatchObject({ method: "session.open", params: { root: "/work" } });
  expect(session.session).toMatchObject({ id: "s1", name: null, lastActiveAt: 0 });
});

it("returns nothing from a call whose reply is empty", async () => {
  const { request, result } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const close = yield* Effect.forkChild(daemon.session.close({ session: "s1" }));
      const request = yield* ws.reply(1, {});
      return { request, result: yield* Fiber.join(close) };
    }),
  );

  expect(request).toMatchObject({ method: "session.close", params: { session: "s1" } });
  expect(result).toBeUndefined();
});

it("fails a call whose reply doesn't decode", async () => {
  const error = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const list = yield* Effect.forkChild(Effect.flip(daemon.session.list));
      yield* ws.reply(1, { sessions: [{ id: "s1" }] });
      return yield* Fiber.join(list);
    }),
  );

  expect(error).toBeInstanceOf(BadReply);
  expect(error).toMatchObject({ method: "session.list" });
});

it("streams one kind of event, decoded", async () => {
  const changes = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const changes = yield* daemon.session.changed;
      ws.receive({ jsonrpc: "2.0", method: "session.removed", params: { session: "s0" } });
      ws.receive({ jsonrpc: "2.0", method: "session.changed", params: { session: SESSION } });
      ws.drop();
      return yield* Stream.runCollect(changes);
    }),
  );

  expect(changes).toHaveLength(1);
  expect(changes[0]?.session).toMatchObject({ id: "s1", status: { state: "running" } });
});

const JOB = {
  id: "j1",
  kind: "plane.create",
  detail: { plane: "feat" },
  startedAt: 1,
  startedBy: { name: "bitplane-cc", version: "0.9.0" },
  status: { state: "running" },
};

it("renames a session and decodes the daemon's reply", async () => {
  const { request, session } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const rename = yield* Effect.forkChild(daemon.session.rename({ session: "s1", name: "api" }));
      const request = yield* ws.reply(1, { session: { ...SESSION, name: "api" } });
      return { request, session: yield* Fiber.join(rename) };
    }),
  );

  expect(request).toMatchObject({
    method: "session.rename",
    params: { session: "s1", name: "api" },
  });
  expect(session.session).toMatchObject({ id: "s1", name: "api" });
});

it("lists the projects bp can make planes from", async () => {
  const { request, projects } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const projects = yield* Effect.forkChild(daemon.plane.projects);
      const request = yield* ws.reply(1, {
        projects: [{ name: "api", sourceRepoPresent: true }],
      });
      return { request, projects: yield* Fiber.join(projects) };
    }),
  );

  expect(request.method).toBe("plane.projects");
  expect(projects).toEqual({ projects: [{ name: "api", sourceRepoPresent: true }] });
});

it("lists the jobs", async () => {
  const { request, jobs } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const list = yield* Effect.forkChild(daemon.job.list);
      const request = yield* ws.reply(1, { jobs: [JOB] });
      return { request, jobs: yield* Fiber.join(list) };
    }),
  );

  expect(request.method).toBe("job.list");
  expect(jobs.jobs).toEqual([{ ...JOB, phase: null, finishedAt: null }]);
});

it("streams job changes and removals in the order they arrived", async () => {
  const events = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const events = yield* daemon.job.events;
      ws.receive({ jsonrpc: "2.0", method: "job.removed", params: { job: "j0" } });
      ws.receive({ jsonrpc: "2.0", method: "job.log", params: { job: "j1", lines: ["x"] } });
      ws.receive({ jsonrpc: "2.0", method: "job.changed", params: { job: JOB } });
      ws.drop();
      return yield* Stream.runCollect(events);
    }),
  );

  expect(events.map((event) => event.method)).toEqual(["job.removed", "job.changed"]);
  expect(events[1]?.params).toMatchObject({ job: { id: "j1", status: { state: "running" } } });
});

it("streams a job's log lines", async () => {
  const logs = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const logs = yield* daemon.job.log;
      ws.receive({ jsonrpc: "2.0", method: "job.changed", params: { job: JOB } });
      ws.receive({
        jsonrpc: "2.0",
        method: "job.log",
        params: { job: "j1", lines: ["fetching", "done"], dropped: 2 },
      });
      ws.drop();
      return yield* Stream.runCollect(logs);
    }),
  );

  expect(logs).toEqual([{ job: "j1", lines: ["fetching", "done"], dropped: 2 }]);
});

it("fails with the tagged error of a code the method lists", async () => {
  const { open, restart } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const open = yield* Effect.forkChild(Effect.flip(daemon.session.open({ root: "/work" })));
      yield* ws.replyError(1, {
        code: -32000,
        message: "agent is live",
        data: { code: "AGENT_LIVE", detail: { session: "s2" } },
      });
      const restart = yield* Effect.forkChild(
        Effect.flip(daemon.session.restart({ session: "s1" })),
      );
      yield* ws.replyError(2, {
        code: -32000,
        message: "root is gone",
        data: { code: "ROOT_GONE" },
      });
      return { open: yield* Fiber.join(open), restart: yield* Fiber.join(restart) };
    }),
  );

  expect(open).toBeInstanceOf(AgentLive);
  expect(open).toMatchObject({ message: "agent is live", detail: { session: "s2" } });
  expect(restart).toBeInstanceOf(RootGone);
  expect(restart).toMatchObject({ message: "root is gone", detail: null });
});

it("keeps an RpcError for a code the method doesn't list", async () => {
  const { unmapped, other } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const unmapped = yield* Effect.forkChild(Effect.flip(daemon.session.open({ root: "/w" })));
      yield* ws.replyError(1, {
        code: -32000,
        message: "no agent module",
        data: { code: "MODULE_UNAVAILABLE" },
      });
      const other = yield* Effect.forkChild(Effect.flip(daemon.session.close({ session: "s1" })));
      yield* ws.replyError(2, {
        code: -32000,
        message: "root is gone",
        data: { code: "ROOT_GONE" },
      });
      return { unmapped: yield* Fiber.join(unmapped), other: yield* Fiber.join(other) };
    }),
  );

  expect(unmapped).toBeInstanceOf(RpcError);
  expect(unmapped).toMatchObject({ data: { code: "MODULE_UNAVAILABLE" } });
  expect(other).toBeInstanceOf(RpcError);
});

it("opens an attachment and streams its frames", async () => {
  const { request, opened, frames } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const stream = yield* daemon.attachment.frames;
      const taken = yield* Effect.forkChild(Stream.runCollect(Stream.take(stream, 1)));
      const open = yield* Effect.forkChild(
        daemon.attachment.open({ session: "s1", cols: 80, rows: 24 }),
      );
      const request = yield* ws.reply(1, { attachment: 3, session: SESSION });
      ws.receive(encodeFrame({ kind: "snapshot", attachment: 3, offset: 0, data: bytes("$ ") }));
      return { request, opened: yield* Fiber.join(open), frames: yield* Fiber.join(taken) };
    }),
  );

  expect(request).toMatchObject({
    method: "session.attachment.open",
    params: { session: "s1", cols: 80, rows: 24 },
  });
  expect(opened).toMatchObject({ attachment: 3, session: { id: "s1" } });
  expect(Array.from(frames)).toEqual([
    { kind: "snapshot", attachment: 3, offset: 0, data: bytes("$ ") },
  ]);
});

it("sends input as a frame and acks as a notification", async () => {
  const { binary, ack } = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      yield* daemon.attachment.input(3, bytes("ls\r"));
      yield* daemon.attachment.ack({ attachment: 3, bytes: 2 });
      return { binary: ws.sentBinary, ack: yield* ws.request(1) };
    }),
  );

  expect(binary).toEqual([encodeFrame({ kind: "input", attachment: 3, data: bytes("ls\r") })]);
  expect(ack).toEqual({
    jsonrpc: "2.0",
    method: "session.attachment.ack",
    params: { attachment: 3, bytes: 2 },
  });
});

it("streams attachment errors", async () => {
  const errors = await run(
    Effect.gen(function* () {
      const { ws, daemon } = yield* connect("box");
      const stream = yield* daemon.attachment.error;
      const taken = yield* Effect.forkChild(Stream.runCollect(Stream.take(stream, 1)));
      yield* Effect.yieldNow;
      ws.receive({
        jsonrpc: "2.0",
        method: "session.attachment.error",
        params: { attachment: 3, code: "UNKNOWN_ATTACHMENT", message: "gone" },
      });
      return yield* Fiber.join(taken);
    }),
  );

  expect(Array.from(errors)).toEqual([
    { attachment: 3, code: "UNKNOWN_ATTACHMENT", message: "gone" },
  ]);
});

const bytes = (text: string) => new TextEncoder().encode(text);

// A client of `hostId`'s daemon whose hello the fake daemon answered.
const connect = (hostId: string) =>
  Effect.gen(function* () {
    const opened = FakeWebSocket.opened.length;
    const client = yield* Effect.forkChild(makeDaemonClient(hostId));
    const ws = yield* FakeWebSocket.next(opened);
    yield* ws.reply(0, HELLO);
    return { ws, daemon: yield* Fiber.join(client) };
  });
