import { GhosttyCore } from "@wterm/ghostty";

// Budgets under ~1 MB don't take effect.
export const SCROLLBACK_BYTES = 8 * 1024 * 1024;

// Cores live outside React, by terminal key, so a remounted pane keeps its screen.
const cores = new Map<string, Promise<GhosttyCore>>();

// The terminal's core, created on first use.
export function terminalCore(key: string): Promise<GhosttyCore> {
  let core = cores.get(key);
  if (!core) {
    core = GhosttyCore.load({
      scrollbackLimit: SCROLLBACK_BYTES,
      backgroundColor: "#000000",
      foregroundColor: "#f5f5f5",
    });
    cores.set(key, core);
  }
  return core;
}

// Frees the core once React unmounted its terminal: `WTerm.destroy()` doesn't
// dispose a core passed in, and rendering a disposed core reads freed WASM memory.
export function disposeTerminal(key: string): void {
  const core = cores.get(key);
  if (!core) return;
  cores.delete(key);
  void core.then((loaded) => setTimeout(() => loaded.dispose(), 50));
}

export function disposeAllTerminals(): void {
  for (const key of [...cores.keys()]) disposeTerminal(key);
}
