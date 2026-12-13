/**
 * The Settings dialog and the daemon restart: host settings through the
 * daemon (`settings.get` / `settings.set`), cc's own settings file, and the
 * confirmation a restart asks for.
 */
import { commands, type SettingsError } from "../ipc";
import { applyAccent } from "../settings/accent";
import { type Edits, rebase, toOps } from "../settings/draft";
import { type HostPage, type RestartSession, useStore } from "./store";

/** The only host until M2 brings remote ones. */
export const LOCAL_HOST = "local";

const get = useStore.getState;
const set = useStore.setState;

export function openSettings(page: string = get().settingsPage ?? LOCAL_HOST): void {
  set({ settingsPage: page });
}

export function closeSettings(): void {
  set({ settingsPage: null });
}

export function toggleSettings(): void {
  if (get().settingsPage === null) openSettings();
  else closeSettings();
}

/** Reads the host's settings and the daemon's process. */
export async function loadHost(id: string): Promise<void> {
  const [settings, info] = await Promise.all([
    commands.hostSettingsGet().then(
      (settings) => ({ settings, loadError: null }),
      (error: unknown) => ({ settings: null, loadError: settingsMessage(error) }),
    ),
    commands.daemonInfo().catch(() => null),
  ]);
  updateHost(id, (page) => ({
    ...(settings.settings || !page.settings ? settings : { loadError: settings.loadError }),
    info,
  }));
}

export function setEdits(id: string, edits: Edits): void {
  updateHost(id, () => ({ edits, saveError: null }));
}

export function discardEdits(id: string): void {
  updateHost(id, () => ({ edits: {}, saveError: null, conflict: false }));
}

/** One `settings.set` with every edit; a file changed since is read again and the draft rebased on it. */
export async function saveEdits(id: string): Promise<void> {
  const page = get().hosts[id];
  if (!page?.settings || page.saving) return;
  const { settings, edits } = page;
  updateHost(id, () => ({ saving: true, saveError: null }));
  try {
    const saved = await commands.hostSettingsSet({
      revision: settings.revision,
      ops: toOps(edits),
    });
    updateHost(id, () => ({ settings: saved, edits: {}, conflict: false, saving: false }));
  } catch (error) {
    if (isSettingsError(error) && error.code === "changed") {
      const fresh = await commands.hostSettingsGet().catch(() => null);
      updateHost(id, (page) =>
        fresh
          ? {
              settings: fresh,
              edits: rebase(settings.file.document, fresh.file.document, page.edits),
              conflict: true,
              saving: false,
            }
          : { conflict: true, saving: false },
      );
      return;
    }
    updateHost(id, () => ({ saveError: settingsMessage(error), saving: false }));
  }
}

export function dismissRestartError(): void {
  set({ restartError: null });
}

/** Applies the accent at once, then saves it to cc's settings file. */
export async function pickAccent(accent: string): Promise<void> {
  const before = get().cc;
  if (!before) return;
  applyAccent(accent, before.defaultAccent);
  try {
    const cc = await commands.ccSettingsSetAccent(accent);
    set({ cc, ccError: null });
  } catch (error) {
    applyAccent(before.accent, before.defaultAccent);
    set({ ccError: String(error) });
  }
}

/** A daemon restart ends every session's processes, so running ones are confirmed first. */
export async function requestDaemonRestart(): Promise<void> {
  const sessions = await busySessions(runningSessions());
  if (sessions.length === 0) {
    await restartDaemon();
    return;
  }
  set({ dialog: { kind: "confirmRestart", sessions } });
}

export async function restartDaemon(): Promise<void> {
  if (get().dialog?.kind === "confirmRestart") set({ dialog: null });
  const daemon = get().daemon;
  const instance = daemon.kind === "connected" ? daemon.instance : "";
  set({ restartError: null });
  try {
    await commands.daemonRestart();
  } catch (error) {
    const message = String(error);
    set({ restartError: { message, instance } });
    if (get().settingsPage === null) {
      set({ notice: `Couldn't restart the session daemon: ${message}` });
    }
  }
}

/** The running sessions' ids. */
export function runningSessions(): number[] {
  return Object.values(get().sessions)
    .filter((s) => s.status.kind === "running")
    .map((s) => s.id);
}

/** These sessions, each with what keeps it busy. */
export async function busySessions(ids: number[]): Promise<RestartSession[]> {
  return Promise.all(
    ids.map(async (id) => {
      const busy = await commands.sessionBusy(id).catch(() => null);
      return { id, busy: busy?.busy ? (busy.processName ?? "busy") : null };
    }),
  );
}

const emptyPage = (): HostPage => ({
  settings: null,
  loadError: null,
  edits: {},
  conflict: false,
  saveError: null,
  saving: false,
  info: null,
});

function updateHost(id: string, update: (page: HostPage) => Partial<HostPage>): void {
  set((state) => {
    const page = state.hosts[id] ?? emptyPage();
    return { hosts: { ...state.hosts, [id]: { ...page, ...update(page) } } };
  });
}

function isSettingsError(error: unknown): error is SettingsError {
  return typeof error === "object" && error !== null && "code" in error && "message" in error;
}

function settingsMessage(error: unknown): string {
  return isSettingsError(error) ? error.message : String(error);
}
