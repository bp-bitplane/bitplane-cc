// Opens the gateway connection and exchanges `gateway.hello`, the first request
// every gateway connection must send (bitplane-protocol ADR 0024). No Effect and
// no libraries on purpose: the wire protocol with nothing on top.

export const PROTOCOL_VERSION = 1;

export type GatewayHelloResult = {
  protocolVersion: number;
  gateway: { name: string; version: string; instance: string; mode: string };
  daemonVersion: string;
};

export type LogEntry = { kind: "info" | "sent" | "received" | "error"; text: string };

export function gatewayHello(
  gatewayUrl: string,
  log: (entry: LogEntry) => void,
  WebSocketImpl: typeof WebSocket = WebSocket,
): Promise<GatewayHelloResult> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocketImpl(`${gatewayUrl}/ws`);
    const id = 1;
    let opened = false;
    let settled = false;
    const settle = (outcome: () => void) => {
      if (settled) return;
      settled = true;
      outcome();
      socket.close(1000, "done");
    };

    socket.addEventListener("open", () => {
      opened = true;
      log({ kind: "info", text: `connected to ${socket.url}` });
      const text = JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "gateway.hello",
        params: {
          protocolVersion: PROTOCOL_VERSION,
          minProtocolVersion: PROTOCOL_VERSION,
          client: { name: "bitplane-cc-web", version: "0.0.0" },
        },
      });
      log({ kind: "sent", text });
      socket.send(text);
    });

    socket.addEventListener("message", (event: MessageEvent) => {
      if (typeof event.data !== "string") {
        log({ kind: "received", text: "binary message" });
        return;
      }
      log({ kind: "received", text: event.data });
      const message = JSON.parse(event.data);
      if (message.id !== id) return;
      if (message.error) {
        const error = new Error(`${message.error.code}: ${message.error.message}`);
        settle(() => reject(error));
      } else {
        settle(() => resolve(message.result));
      }
    });

    socket.addEventListener("close", (event: CloseEvent) => {
      if (opened) {
        log({ kind: "info", text: `closed (code ${event.code})` });
        settle(() => reject(new Error("the connection closed before gateway.hello was answered")));
        return;
      }
      // The browser hides the HTTP status of a refused upgrade from JavaScript.
      const error = new Error(
        `closed before opening (code ${event.code}): the gateway is not running, ` +
          `or it refused this page's origin (see BPG_ALLOWED_ORIGINS)`,
      );
      log({ kind: "error", text: error.message });
      settle(() => reject(error));
    });
  });
}
