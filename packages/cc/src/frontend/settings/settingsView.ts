import type { GatewayHelloResult, HelloResult, Resolved } from "@bitplane/protocol/schema";
import type {
  DaemonFact,
  DaemonStatus,
  HostState,
  SettingsHost,
  Tone,
} from "@bitplane/ui/patterns";
import { loadsNothing } from "../../backend/settings/fileStatus";
import type { DaemonStateData } from "../../backend/state/DaemonState";
import type { HostSettingsPage } from "../../backend/state/hostSettings";

// The Settings dialog's pages: cc's own, the gateway's, and one per host.
export type SettingsPageId = typeof CC_PAGE | typeof GATEWAY_PAGE | HostPageId;

export const CC_PAGE = "cc";
export const GATEWAY_PAGE = "gateway";

export const hostPage = (hostId: string): HostPageId => `${HOST_PAGE}${hostId}`;

export const hostOfPage = (page: SettingsPageId) =>
  isHostPage(page) ? page.slice(HOST_PAGE.length) : null;

// A nav item's id as a page; anything else, such as Add gateway, is cc's own page.
export const settingsPage = (id: string): SettingsPageId =>
  id === GATEWAY_PAGE || isHostPage(id) ? id : CC_PAGE;

export const USER_RUN_HINT = "This daemon is run on the host; restart it there";

// The host's tone in the nav: its file doesn't load or its capture failed, as `hello` already
// says before `settings.get` answers; else saved changes not in effect.
export function hostTone(
  hello: HelloResult | undefined,
  page: HostSettingsPage | undefined,
): SettingsHost["tone"] {
  const settings = page?.settings;
  if (
    hello?.settings.error ||
    hello?.settings.captureError ||
    (settings &&
      (loadsNothing(settings.file.status) ||
        loadsNothing(settings.loaded.status) ||
        captureFailure(settings.effective)))
  ) {
    return "destructive";
  }
  return settings?.pendingRestart ? "pending" : undefined;
}

export function captureFailure(resolved: Resolved): string | null {
  const status = resolved.capture.status;
  return typeof status === "object" ? status.failed : null;
}

export interface DaemonCardView {
  readonly status: DaemonStatus;
  readonly summary: string;
  // The gateway's newer daemon version, which a restart starts instead.
  readonly update?: string;
  readonly userRun?: string;
  readonly facts: readonly DaemonFact[];
  readonly restartAttention: boolean;
  readonly restartDisabled: boolean;
  readonly error?: string;
}

// The Host page's card: its daemon's status, sessions and settings state.
export function daemonCardView({
  state,
  run,
  local,
  error,
  data,
  gatewayHello,
  page,
}: {
  // The host's state, as the Sidebar shows it.
  state: HostState;
  run: "gateway" | "user" | "unknown";
  local: boolean;
  error?: string;
  data: DaemonStateData | undefined;
  gatewayHello: GatewayHelloResult | undefined;
  page: HostSettingsPage | undefined;
}): DaemonCardView {
  const settings = page?.settings;
  const hello = data?.hello;
  const status = STATUS[state];
  const where = run === "user" ? "run on the host" : local ? "local" : "remote";
  const summary =
    status === "connected" && hello
      ? `v${hello.daemon.version} · ${where}`
      : status === "restarting"
        ? "Restarting…"
        : status === "connecting"
          ? "Connecting…"
          : status === "failed"
            ? "Not reachable"
            : "Not running";
  const newer = gatewayHello?.daemonVersion;
  const update =
    run === "gateway" && hello && newer && compareVersions(hello.daemon.version, newer) < 0
      ? newer
      : undefined;
  const running = [...(data?.sessions?.values() ?? [])].filter(
    (s) => s.status.state === "running",
  ).length;
  const settingsFact = settings && settingsState(settings);
  return {
    status,
    summary,
    update,
    userRun: run === "user" ? USER_RUN_HINT : undefined,
    facts: [
      { label: "Sessions", value: `${running} running` },
      ...(settingsFact ? [{ label: "Settings", ...settingsFact }] : []),
      ...(settings ? [{ label: "File", value: settings.path, mono: true }] : []),
    ],
    restartAttention: settings?.pendingRestart ?? false,
    restartDisabled: status !== "connected",
    error: status === "failed" ? error : undefined,
  };
}

// Orders release versions numerically: `0.10.0` is after `0.9.0`.
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) =>
    (version.split(/[-+]/)[0] ?? "").split(".").map((part) => Number.parseInt(part, 10) || 0);
  const [left, right] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

const STATUS: Record<HostState, DaemonStatus> = {
  ready: "connected",
  connecting: "connecting",
  unknown: "connecting",
  restarting: "restarting",
  error: "failed",
  unreachable: "failed",
  idle: "stopped",
};

function settingsState(settings: NonNullable<HostSettingsPage["settings"]>): {
  value: string;
  tone?: Tone;
} {
  if (loadsNothing(settings.loaded.status)) {
    return { value: "file doesn't load — running with none", tone: "destructive" };
  }
  if (captureFailure(settings.effective)) {
    return { value: "login-shell capture failed", tone: "warning" };
  }
  if (settings.pendingRestart) return { value: "saved changes not in effect", tone: "pending" };
  return { value: "in effect" };
}

type HostPageId = `host:${string}`;

const HOST_PAGE = "host:";

const isHostPage = (id: string): id is HostPageId => id.startsWith(HOST_PAGE);
