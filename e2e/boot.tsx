import "@wterm/dom/css";
import "../src/app.css";
import { emit } from "@tauri-apps/api/event";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { createRoot } from "react-dom/client";
import { App } from "../src/App";

declare global {
  interface Window {
    /** Exposed by the `backend` fixture: answers every IPC command from the test. */
    __ccIpc(cmd: string, args: unknown): Promise<unknown>;
    __ccEmit(event: string, payload: unknown): Promise<void>;
  }
}

mockWindows("main");
mockIPC((cmd, payload) => window.__ccIpc(cmd, payload ?? {}), { shouldMockEvents: true });
window.__ccEmit = (event, payload) => emit(event, payload);

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from app.html");
createRoot(root).render(<App />);
