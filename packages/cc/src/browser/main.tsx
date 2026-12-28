import { Effect, Layer } from "effect";
import { GatewayEndpoint, startBackend } from "../backend";
import { startFrontend } from "../frontend";
import { BrowserCcSettingsFile } from "./BrowserCcSettingsFile";
import { gatewayUrl } from "./gatewayUrl";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");

const backend = await startBackend(
  Layer.merge(
    BrowserCcSettingsFile,
    Layer.succeed(GatewayEndpoint, { url: gatewayUrl(), ready: Effect.void }),
  ),
);

startFrontend(backend, {
  root,
  openLinkExternally: (url) => void window.open(url, "_blank", "noopener"),
});
