import type { LiveFlag } from "@bitplane/cc/frontend";
import { getCurrentWindow } from "@tauri-apps/api/window";

// Whether macOS draws its traffic lights over the sidebar; they hide in fullscreen.
export async function makeTitlebarInset(): Promise<LiveFlag | undefined> {
  if (!navigator.platform.startsWith("Mac")) return undefined;
  const window = getCurrentWindow();
  const listeners = new Set<() => void>();
  let inset = !(await window.isFullscreen());
  await window.onResized(async () => {
    inset = !(await window.isFullscreen());
    for (const listener of listeners) listener();
  });
  return {
    get: () => inset,
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
  };
}
