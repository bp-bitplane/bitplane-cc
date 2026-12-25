import type { SessionOpenAgent } from "@bitplane/protocol/schema";
import type { PlaneKind } from "@bitplane/ui/patterns";
import { type Action, labelFor, type Platform } from "../keymap";
import type { DaemonView, PlaneView } from "../shell/daemonView";
import { resumableAgents, resumeOf } from "../shell/launcherView";
import type { HostsView } from "../shell/sidebarView";
import type { SelectedPlane, UiStateData } from "../state/UiState";

export interface PaletteGroup {
  readonly id: "planes" | "resume" | "commands";
  readonly label?: string;
  readonly items: readonly PaletteItem[];
}

export interface PaletteItem {
  readonly id: string;
  readonly label: string;
  /** A plane's badges. */
  readonly badges?: {
    readonly kind: PlaneKind;
    readonly findings: readonly string[];
    readonly sessionCount: number;
  };
  /** The agent kind, for a session to resume. */
  readonly kind?: string;
  readonly shortcut?: string;
  readonly action: PaletteAction;
}

export type PaletteAction =
  | { readonly kind: "selectPlane"; readonly plane: SelectedPlane }
  | {
      readonly kind: "resume";
      readonly hostId: string;
      readonly plane: PlaneView;
      readonly agent: SessionOpenAgent;
    }
  | { readonly kind: "createPlane" }
  | { readonly kind: "duplicate"; readonly plane: SelectedPlane }
  | { readonly kind: "newSession" }
  | { readonly kind: "closeSession"; readonly hostId: string; readonly session: string }
  | { readonly kind: "refresh" }
  | { readonly kind: "sidebarView"; readonly view: UiStateData["sidebarView"] }
  | { readonly kind: "hostFilter"; readonly hostId: string | null }
  | { readonly kind: "daemonInfo"; readonly hostId: string };

/**
 * ⌘P: the shown hosts' planes to switch to, their agent sessions to resume, then what else
 * can be done from here.
 */
export function paletteView({
  hosts,
  daemons,
  selected,
  activeSession,
  sidebarView,
  platform,
}: {
  hosts: HostsView;
  daemons: ReadonlyMap<string, DaemonView>;
  selected: SelectedPlane | null;
  /** The session whose tab is on screen. */
  activeSession: {
    readonly hostId: string;
    readonly session: string;
    readonly label: string;
  } | null;
  sidebarView: UiStateData["sidebarView"];
  platform: Platform;
}): PaletteGroup[] {
  const several = hosts.hosts.length > 1;
  const shown = hosts.shown.flatMap((host) =>
    (daemons.get(host.id)?.planes ?? []).map((plane) => ({
      hostId: host.id,
      daemon: daemons.get(host.id) as DaemonView,
      plane,
      name: several ? `${plane.id} on ${host.id}` : plane.id,
    })),
  );
  const shortcut = (action: Action) => labelFor(platform, action) || undefined;
  const current = selected && shown.find((p) => isPlane(p, selected));
  const startable = current && current.plane.kind !== "gone" && current.plane.kind !== "creating";

  const commands: PaletteItem[] = [
    {
      id: "create",
      label: "Create plane",
      shortcut: shortcut("createPlane"),
      action: { kind: "createPlane" },
    },
    ...(current?.plane.kind === "ready" && current.plane.plane !== null
      ? [
          {
            id: "duplicate",
            label: `Duplicate ${current.name}`,
            action: {
              kind: "duplicate",
              plane: { hostId: current.hostId, planeId: current.plane.id },
            } as const,
          },
        ]
      : []),
    ...(startable
      ? [
          {
            id: "new-session",
            label: `New session in ${current.name}`,
            shortcut: shortcut("newTab"),
            action: { kind: "newSession" } as const,
          },
        ]
      : []),
    ...(activeSession
      ? [
          {
            id: "close-session",
            label: `Close ${activeSession.label}`,
            shortcut: shortcut("closeTab"),
            action: { kind: "closeSession", ...activeSession } as const,
          },
        ]
      : []),
    {
      id: "refresh",
      label: "Refresh planes",
      shortcut: shortcut("refresh"),
      action: { kind: "refresh" },
    },
    sidebarView === "planes"
      ? {
          id: "sidebar-view",
          label: "Show Recent",
          shortcut: shortcut("sidebarView"),
          action: { kind: "sidebarView", view: "recent" },
        }
      : {
          id: "sidebar-view",
          label: "Show planes",
          shortcut: shortcut("sidebarView"),
          action: { kind: "sidebarView", view: "planes" },
        },
    ...(several && hosts.filter !== null
      ? [
          {
            id: "filter:all",
            label: "Show all hosts",
            action: { kind: "hostFilter", hostId: null } as const,
          },
        ]
      : []),
    ...(several
      ? hosts.hosts
          .filter((host) => host.id !== hosts.filter)
          .map(
            (host): PaletteItem => ({
              id: `filter:${host.id}`,
              label: `Show only ${host.id}`,
              action: { kind: "hostFilter", hostId: host.id },
            }),
          )
      : []),
    ...hosts.hosts.map(
      (host): PaletteItem => ({
        id: `daemon:${host.id}`,
        label: several ? `Session daemon info for ${host.id}` : "Session daemon info",
        action: { kind: "daemonInfo", hostId: host.id },
      }),
    ),
  ];

  return [
    {
      id: "planes",
      items: shown.map(({ hostId, plane, name }) => ({
        id: `plane:${hostId}/${plane.id}`,
        label: name,
        badges: { kind: plane.kind, findings: plane.findings, sessionCount: plane.tabs.length },
        action: { kind: "selectPlane", plane: { hostId, planeId: plane.id } },
      })),
    },
    {
      id: "resume",
      label: "Resume",
      items: shown.flatMap(({ hostId, daemon, plane, name }) =>
        resumableAgents(daemon, plane).map((agent) => ({
          id: `resume:${hostId}/${agent.agentSession}`,
          label: `Resume agent session ${agent.name ?? agent.agentSession} in ${name}`,
          kind: agent.kind,
          action: { kind: "resume", hostId, plane, agent: resumeOf(agent) },
        })),
      ),
    },
    { id: "commands", label: "Commands", items: commands },
  ];
}

const isPlane = (p: { hostId: string; plane: PlaneView }, selected: SelectedPlane) =>
  p.hostId === selected.hostId && p.plane.id === selected.planeId;
