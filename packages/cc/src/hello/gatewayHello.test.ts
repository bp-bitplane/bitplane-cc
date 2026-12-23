import { gatewayHello, type LogEntry } from "./gatewayHello";

const result = {
  protocolVersion: 1,
  gateway: { name: "bpg-server", version: "0.1.0", instance: "abc", mode: "explicit" },
  daemonVersion: "0.1.0",
};

it("sends gateway.hello first and resolves with its result", async () => {
  const log: LogEntry[] = [];
  const hello = gatewayHello("ws://gw", (entry) => log.push(entry), FakeSocket.asWebSocket());
  const socket = FakeSocket.last();
  expect(socket.url).toBe("ws://gw/ws");

  socket.open();
  const request = JSON.parse(socket.sent[0] ?? "");
  expect(request).toMatchObject({
    jsonrpc: "2.0",
    method: "gateway.hello",
    params: { protocolVersion: 1, minProtocolVersion: 1, client: { name: "bitplane-cc-web" } },
  });
  socket.receive({ jsonrpc: "2.0", id: request.id, result });

  await expect(hello).resolves.toEqual(result);
  expect(socket.closed).toBe(true);
  expect(log.map((entry) => entry.kind)).toEqual(["info", "sent", "received"]);
});

it("rejects with the error reply's code", async () => {
  const hello = gatewayHello("ws://gw", () => {}, FakeSocket.asWebSocket());
  const socket = FakeSocket.last();
  socket.open();
  socket.receive({ jsonrpc: "2.0", id: 1, error: { code: -32001, message: "unsupported" } });

  await expect(hello).rejects.toThrow("-32001: unsupported");
});

it("explains a socket that closes before it opens", async () => {
  const hello = gatewayHello("ws://gw", () => {}, FakeSocket.asWebSocket());
  FakeSocket.last().closeWith(1006);

  await expect(hello).rejects.toThrow(/closed before opening \(code 1006\).*BPG_ALLOWED_ORIGINS/);
});

class FakeSocket extends EventTarget {
  private static sockets: FakeSocket[] = [];
  sent: string[] = [];
  closed = false;

  static asWebSocket(): typeof WebSocket {
    return FakeSocket as unknown as typeof WebSocket;
  }

  static last(): FakeSocket {
    const socket = FakeSocket.sockets.at(-1);
    if (!socket) throw new Error("no socket was opened");
    return socket;
  }

  constructor(readonly url: string) {
    super();
    FakeSocket.sockets.push(this);
  }

  send(text: string) {
    this.sent.push(text);
  }

  close() {
    this.closed = true;
  }

  open() {
    this.dispatchEvent(new Event("open"));
  }

  receive(message: unknown) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(message) }));
  }

  closeWith(code: number) {
    this.dispatchEvent(new CloseEvent("close", { code }));
  }
}
