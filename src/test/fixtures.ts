import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import type { PlanesModel, SessionInfo } from "../ipc";
import { hostId } from "../store/hosts";
import { initialState, type State, useStore } from "../store/store";

export * from "./builders";

/**
 * Reset the store, then apply `overrides`. A `planes` from `planesModel`
 * also becomes its host's model, so later host updates keep it.
 */
export function seed(overrides: Partial<State> = {}): void {
  const planes = overrides.planes as Partial<PlanesModel> | undefined;
  const hostPlanes =
    overrides.hostPlanes ?? (planes?.host ? { [hostId(planes.host)]: planes as PlanesModel } : {});
  useStore.setState({ ...initialState(), platform: "mac", hostPlanes, ...overrides }, true);
}

export function sessionsById(...sessions: SessionInfo[]): Record<number, SessionInfo> {
  return Object.fromEntries(sessions.map((s) => [s.id, s]));
}

export interface Call {
  cmd: string;
  args: Record<string, unknown>;
}

/**
 * Mock the backend. `handlers` answer commands by name; anything else
 * resolves to null. Every call is recorded.
 */
export function mockBackend(
  handlers: Record<string, (args: Record<string, unknown>) => unknown> = {},
) {
  const calls: Call[] = [];
  mockWindows("main");
  mockIPC(
    (cmd, payload) => {
      const args = (payload ?? {}) as Record<string, unknown>;
      calls.push({ cmd, args });
      const handler = handlers[cmd];
      return handler ? handler(args) : null;
    },
    { shouldMockEvents: true },
  );
  return {
    calls,
    called: (cmd: string) => calls.filter((c) => c.cmd === cmd),
  };
}

export const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
