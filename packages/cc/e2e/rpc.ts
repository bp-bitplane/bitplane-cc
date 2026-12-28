import { DEFAULT_GATEWAY_URL } from "../src/browser/gatewayUrl";

export type Rpc = {
  call: (method: string, params?: unknown) => Promise<unknown>;
  close: () => void;
};

// A JSON-RPC connection to the Docker gateway (`/ws`) or one of its hosts' daemons
// (`/ws/hosts/<id>`), past its hello.
export async function connect(path: string): Promise<Rpc> {
  const socket = new WebSocket(`${DEFAULT_GATEWAY_URL}${path}`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error(`connecting to ${path} failed`));
  });
  const call = calls(socket);
  const hello = { protocolVersion: 1, minProtocolVersion: 1, client: CLIENT };
  await call(path === "/ws" ? "gateway.hello" : "hello", hello);
  return { call, close: () => socket.close() };
}

// Runs `use` on a fresh connection to `path`, and closes it after.
export async function withRpc<A>(path: string, use: (rpc: Rpc) => Promise<A>): Promise<A> {
  const rpc = await connect(path);
  try {
    return await use(rpc);
  } finally {
    rpc.close();
  }
}

const CLIENT = { name: "bitplane-cc-e2e", version: "0.0.0" };

function calls(socket: WebSocket) {
  let nextId = 0;
  const pending = new Map<number, (message: RpcResponse) => void>();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as RpcResponse;
    if (typeof message.id === "number") pending.get(message.id)?.(message);
  };
  return (method: string, params: unknown = {}) =>
    new Promise<unknown>((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 10_000);
      pending.set(id, (message) => {
        clearTimeout(timer);
        pending.delete(id);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
    });
}

type RpcResponse = { id?: unknown; result?: unknown; error?: { message: string } };
