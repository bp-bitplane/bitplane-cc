import { gatewayUrl } from "../src/app/gatewayUrl";

// The suite runs against the Docker gateway with the seeded `testing` plane;
// it never starts Docker itself.
export default async function globalSetup() {
  const gateway = gatewayUrl({ VITE_GATEWAY_URL: process.env.VITE_GATEWAY_URL });
  const planes = await listPlanes(`${gateway}/ws/hosts/local`).catch((error) => {
    throw notReady(`the gateway at ${gateway} didn't answer (${error})`);
  });
  if (!planes.includes("testing")) {
    throw notReady(`the local daemon has no \`testing\` plane (it has: ${planes.join(", ")})`);
  }
}

async function listPlanes(url: string): Promise<string[]> {
  const socket = new WebSocket(url);
  try {
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(new Error("connection failed"));
    });
    const call = rpc(socket);
    await call("hello", {
      protocolVersion: 1,
      minProtocolVersion: 1,
      client: { name: "bitplane-cc-e2e", version: "0.0.0" },
    });
    const { planes } = (await call("plane.list")) as { planes: { id: string }[] };
    return planes.map((plane) => plane.id);
  } finally {
    socket.close();
  }
}

function rpc(socket: WebSocket) {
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

function notReady(reason: string) {
  return new Error(
    `e2e needs the Docker gateway, but ${reason}.\n` +
      "Run `pnpm --filter @bitplane/cc gateway:up` and `pnpm --filter @bitplane/cc gateway:seed`.",
  );
}

type RpcResponse = { id?: unknown; result?: unknown; error?: { message: string } };
