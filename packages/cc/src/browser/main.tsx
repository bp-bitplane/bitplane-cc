import "@wterm/dom/css";
import { applyAccent } from "@bitplane/ui/accent";
import { RegistryProvider } from "@effect/atom-react";
import { Effect } from "effect";
import { createRoot } from "react-dom/client";
import { App } from "../frontend/App";
import "../frontend/app.css";
import { BrowserCcSettingsFile } from "../backend/state/CcSettingsFile";
import { readCcSettings } from "../backend/state/CcSettingsState";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");
// Before the first render, so the page never shows the default accent first.
const { accent, defaultAccent } = Effect.runSync(
  readCcSettings.pipe(Effect.provide(BrowserCcSettingsFile)),
);
applyAccent(accent, { defaultAccent });

createRoot(root).render(
  <RegistryProvider>
    <App />
  </RegistryProvider>,
);
