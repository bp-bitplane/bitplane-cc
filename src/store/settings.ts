/**
 * The Settings dialog and the daemon restart: host settings through the
 * daemon (`settings.get` / `settings.set`), cc's own settings file, and the
 * confirmation a restart asks for.
 */

import { applyAccent } from "@bitplane/ui/accent";
import { commands, type SettingsError } from "../ipc";
import { type Edits, rebase, toOps } from "../settings/draft";
import { hostId, hostKeyOf } from "./hosts";
import { hostIdOfPlane, shownHostId } from "./selectors";
import { type HostPage, type RestartSession, useStore } from "./store";

const get = useStore.getState;
const set = useStore.setState;

/** Opens on `page`, else the last one, else the shown plane's host. */
export function openSettings(page?: string): void {
  set({ settingsPage: page ?? get().settingsPage ?? shownHostId(get()) ?? "cc" });
}

const GATEWAY_PAGE = "gateway:";

/** A gateway's Settings page; host ids never start with it. */
export function gatewayPage(url: string): string {
  return GATEWAY_PAGE + url;
}

export function gatewayOfPage(page: string): string | null {
  return page.startsWith(GATEWAY_PAGE) ? page.slice(GATEWAY_PAGE.length) : null;
}

export function closeSettings(): void {
  set({ settingsPage: null });
}

export function toggleSettings(): void {
  if (get().settingsPage === null) openSettings();
  else closeSettings();
}

/** Reads the host's settings and the daemon's process; `id` is a host id. */
export async function loadHost(id: string): Promise<void> {
  const key = hostKeyOf(id);
  if (!key) return;
  const [settings, info] = await Promise.all([
    commands.hostSettingsGet(key).then(
      (settings) => ({ settings, loadError: null }),
      (error: unknown) => ({ settings: null, loadError: settingsMessage(error) }),
    ),
    commands.daemonInfo(key).catch(() => null),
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
  const key = hostKeyOf(id);
  if (!page?.settings || page.saving || !key) return;
  const { settings, edits } = page;
  updateHost(id, () => ({ saving: true, saveError: null }));
  try {
    const saved = await commands.hostSettingsSet(key, {
      revision: settings.revision,
      ops: toOps(edits),
    });
    updateHost(id, () => ({ settings: saved, edits: {}, conflict: false, saving: false }));
  } catch (error) {
    if (isSettingsError(error) && error.code === "changed") {
      const fresh = await commands.hostSettingsGet(key).catch(() => null);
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
  applyAccent(accent, { defaultAccent: before.defaultAccent });
  try {
    const cc = await commands.ccSettingsSetAccent(accent);
    set({ cc, ccError: null });
  } catch (error) {
    applyAccent(before.accent, { defaultAccent: before.defaultAccent });
    set({ ccError: String(error) });
  }
}

/**
 * A daemon restart ends every session's processes on its host, so running ones
 * are confirmed first. `update` starts the gateway's daemon version instead.
 */
export async function requestDaemonRestart(host: string, update = false): Promise<void> {
  const sessions = await busySessions(runningSessions(host));
  if (sessions.length === 0) {
    await restartDaemon(host, update);
    return;
  }
  set({ dialog: { kind: "confirmRestart", host, sessions, update } });
}

export async function restartDaemon(host: string, update = false): Promise<void> {
  if (get().dialog?.kind === "confirmRestart") set({ dialog: null });
  const key = hostKeyOf(host);
  if (!key) return;
  const daemon = get().daemons[host];
  const instance = daemon?.kind === "connected" ? daemon.instance : "";
  set({ restartError: null });
  try {
    await commands.daemonRestart(key, update);
  } catch (error) {
    const message = String(error);
    set({ restartError: { host, message, instance } });
    if (get().settingsPage === null) {
      set({ notice: `Couldn't ${update ? "update" : "restart"} the session daemon: ${message}` });
    }
  }
}

/** The running sessions' ids on `host`. */
/**
 * Saves a host's icon to its gateway's config, for the gateway's next start; `null` removes it.
 */
export async function setHostIcon(host: string, icon: string | null): Promise<void> {
  const key = hostKeyOf(host);
  if (key) await commands.hostSetIcon(key, icon);
}

/** Restarts a gateway cc started, first asking when its local hosts run sessions. */
export async function requestGatewayRestart(url: string): Promise<void> {
  const gateway = get().gateways.find((g) => g.url === url);
  const local = (gateway?.hosts ?? [])
    .filter((host) => host.transport === "local")
    .map((host) => hostId(host.key));
  const sessions = await busySessions(local.flatMap(runningSessions));
  if (sessions.length === 0) {
    await restartGateway(url);
    return;
  }
  set({ dialog: { kind: "confirmGatewayRestart", url, sessions } });
}

export async function restartGateway(url: string): Promise<void> {
  if (get().dialog?.kind === "confirmGatewayRestart") set({ dialog: null });
  try {
    await commands.gatewayRestart(url);
  } catch (error) {
    set({ notice: `Couldn't restart the gateway: ${String(error)}` });
  }
}

export function runningSessions(host: string): number[] {
  const state = get();
  return Object.values(state.sessions)
    .filter((s) => s.status.kind === "running" && hostIdOfPlane(state, s.planeId) === host)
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
