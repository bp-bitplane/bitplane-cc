import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { DEFAULT_BRANCH_INTENT } from "../create-plane/branchIntent";
import type {
  AgentInfo,
  CcSettings,
  CreateArgs,
  CreateInfo,
  DaemonStatus,
  PlaneKind,
  PlaneRow,
  PlanesModel,
  Repo,
  Resolved,
  SessionInfo,
  Settings,
  Status,
} from "../ipc";
import { initialState, type State, useStore } from "../store/store";

export function plane(id: string, kind: PlaneKind = "plane", findings: string[] = []): PlaneRow {
  return { id, directory: `/planes/${id}`, kind, findings, members: [] };
}

export function planesModel(rows: PlaneRow[], overrides: Partial<PlanesModel> = {}): PlanesModel {
  return {
    host: { gateway: "http://127.0.0.1:7420", host: "local" },
    status: { kind: "ready" },
    planesDir: "/planes",
    planesDirExists: true,
    refreshedAt: 0,
    envWarning: null,
    planes: rows,
    ...overrides,
  };
}

export function session(
  id: number,
  planeId: string,
  overrides: Partial<SessionInfo> = {},
): SessionInfo {
  return {
    id,
    key: `key-${id}`,
    planeId,
    seq: id,
    status: { kind: "running" },
    title: null,
    name: null,
    shellName: "zsh",
    rootGone: false,
    agent: null,
    ...overrides,
  };
}

/** An idle agent in the tab whose `key` is `session`, started in `/planes/a`. */
export function agent(
  agentSession: string,
  session: string | null,
  overrides: Partial<AgentInfo> = {},
): AgentInfo {
  return {
    kind: "claude",
    agentSession,
    session,
    cwd: "/planes/a",
    name: null,
    state: { kind: "idle" },
    lastError: null,
    polled: false,
    ...overrides,
  };
}

/** A ready repo on `main` with no changes, then `status` overrides. */
export function repo(name: string, status: Partial<Status> = {}): Repo {
  return {
    name,
    path: `/planes/alpha/projects/${name}`,
    state: {
      kind: "ready",
      status: {
        head: { kind: "branch", name: "main" },
        tracking: null,
        staged: [],
        unstaged: [],
        untracked: [],
        ...status,
      },
    },
  };
}

export function createArgs(id: string): CreateArgs {
  return {
    id,
    branch: "feat/x",
    members: [{ spec: "@api", branch: null }],
    intent: DEFAULT_BRANCH_INTENT,
    noFetch: false,
    noScripts: false,
  };
}

export function createInfo(id: string, overrides: Partial<CreateInfo> = {}): CreateInfo {
  return {
    job: `job-${id}`,
    id,
    args: createArgs(id),
    phase: null,
    status: { kind: "running" },
    log: "",
    startedBy: "bitplane-cc 0.1.0",
    startedAt: 1,
    ...overrides,
  };
}

export function connectedDaemon(
  overrides: Partial<Extract<DaemonStatus, { kind: "connected" }>> = {},
): DaemonStatus {
  return {
    kind: "connected",
    version: "0.1.0",
    instance: "i1",
    restarted: false,
    modules: [],
    settings: { error: null, captureError: null, warnings: 0 },
    ...overrides,
  };
}

export const SETTINGS_PATH = "/home/me/.config/bitplane/sessiond/settings.toml";

export function resolved(overrides: Partial<Resolved> = {}): Resolved {
  return {
    env: {},
    agentClaudeEnv: {},
    claudeCommand: { path: "/usr/local/bin/claude", source: "path" },
    shell: { path: "/bin/zsh", source: "fallback" },
    capture: { enabled: true, timeoutSecs: 10, status: "ok" },
    ...overrides,
  };
}

/** A loaded, unchanged host settings file holding `document`. */
export function hostSettings(document: unknown, overrides: Partial<Settings> = {}): Settings {
  return {
    path: SETTINGS_PATH,
    revision: "r1",
    file: { status: "ok", document },
    loaded: { revision: "r1", status: "ok", warnings: [] },
    pendingRestart: false,
    effective: resolved(),
    next: { ...resolved(), warnings: [] },
    ...overrides,
  };
}

export function ccSettings(overrides: Partial<CcSettings> = {}): CcSettings {
  return {
    path: "/home/me/.config/bitplane/cc/settings.toml",
    file: { status: "ok", document: { version: 1, accent: "#4cb8b4" } },
    accent: "#4cb8b4",
    defaultAccent: "#4cb8b4",
    warnings: [],
    ...overrides,
  };
}

/** Reset the store, then apply `overrides`. */
export function seed(overrides: Partial<State> = {}): void {
  useStore.setState({ ...initialState(), platform: "mac", ...overrides }, true);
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
