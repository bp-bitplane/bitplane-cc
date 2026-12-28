import { DEFAULT_GATEWAY_URL } from "../src/browser/gatewayUrl";
import { withRpc } from "./rpc";

// The suite runs against the Docker gateway with the seeded `testing` plane;
// it never starts Docker itself.
export default async function globalSetup() {
  const planes = await withRpc("/ws/hosts/local", async (daemon) => {
    const { planes } = (await daemon.call("plane.list")) as { planes: { id: string }[] };
    return planes.map((plane) => plane.id);
  }).catch((error) => {
    throw notReady(`the gateway at ${DEFAULT_GATEWAY_URL} didn't answer (${error})`);
  });
  if (!planes.includes("testing")) {
    throw notReady(`the local daemon has no \`testing\` plane (it has: ${planes.join(", ")})`);
  }
}

function notReady(reason: string) {
  return new Error(
    `e2e needs the Docker gateway, but ${reason}.\n` +
      "Run `pnpm --filter @bitplane/cc gateway:up` and `pnpm --filter @bitplane/cc gateway:seed`.",
  );
}
