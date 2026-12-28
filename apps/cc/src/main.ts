import { startBackend } from "@bitplane/cc/backend";
import { startFrontend } from "@bitplane/cc/frontend";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import "./app.css";
import { backendPlatform } from "./backendPlatform";
import { shell } from "./shell";
import { makeTitlebarInset } from "./titlebarInset";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");

const [backend, titlebarInset] = await Promise.all([
  shell.startup().then((startup) => startBackend(backendPlatform(startup))),
  makeTitlebarInset(),
]);

startFrontend(backend, {
  root,
  openLinkExternally: (url) => void openUrl(url),
  pickFolder: () => open({ directory: true, multiple: false }),
  titlebarInset,
});
