import { agentKindName, CommandPalette, KindIcon } from "@bitplane/ui/patterns";
import { useShallow } from "zustand/react/shallow";
import type { AgentInfo } from "../ipc";
import { planeName } from "../store/hosts";
import { agentKindsOf, resumableAgents } from "../store/selectors";
import { closeDialog, resumeAgent, type State, startNewSession, useStore } from "../store/store";

export type LauncherItem =
  | { key: string; type: "terminal"; label: string; disabled: false }
  | {
      key: string;
      type: "agent";
      kind: string;
      label: string;
      disabled: boolean;
      why: string | null;
    }
  | { key: string; type: "resume"; agent: AgentInfo; label: string; disabled: false };

/**
 * What can be started in a plane: a terminal, then each agent kind the
 * daemon knows (unavailable ones disabled, with why), then the plane's
 * agent sessions that can be resumed.
 */
export function launcherItems(
  state: Pick<State, "agentKinds" | "agents" | "planes">,
  planeId: string,
): LauncherItem[] {
  return [
    { key: "terminal", type: "terminal", label: "Terminal", disabled: false },
    ...agentKindsOf(state, planeId).map(
      (k): LauncherItem => ({
        key: `kind:${k.kind}`,
        type: "agent",
        kind: k.kind,
        label: agentKindName(k.kind),
        disabled: !k.available,
        why: k.available ? null : (k.error ?? "unavailable"),
      }),
    ),
    ...resumableAgents(state)
      .filter((r) => r.planeId === planeId)
      .map(
        ({ agent }): LauncherItem => ({
          key: `resume:${agent.agentSession}`,
          type: "resume",
          agent,
          label: `Resume ${agent.name ?? agent.agentSession}`,
          disabled: false,
        }),
      ),
  ];
}

/** "+", ⌘T and an empty plane: type to filter, ↑/↓ to move, Enter to start. */
export function Launcher({ planeId }: { planeId: string }) {
  const state = useStore(
    useShallow(({ agentKinds, agents, planes }) => ({ agentKinds, agents, planes })),
  );
  const items = launcherItems(state, planeId);
  const label = `Start in ${planeName(planeId)}`;
  return (
    <CommandPalette
      open
      onOpenChange={(open) => !open && closeDialog()}
      label={label}
      placeholder={`${label}…`}
      emptyText="Nothing matches"
      groups={[
        {
          id: "start",
          items: items.map((item) => ({
            id: item.key,
            label: item.label,
            icon: <KindIcon kind={iconKind(item)} />,
            disabled: item.disabled,
            reason: item.type === "agent" ? (item.why ?? undefined) : undefined,
          })),
        },
      ]}
      onPick={({ id }) => {
        const item = items.find((i) => i.key === id);
        if (!item) return;
        if (item.type === "resume") void resumeAgent(item.agent, planeId);
        else void startNewSession(planeId, item.type === "agent" ? item.kind : null);
      }}
    />
  );
}

function iconKind(item: LauncherItem): string | null {
  switch (item.type) {
    case "terminal":
      return null;
    case "agent":
      return item.kind;
    case "resume":
      return item.agent.kind;
  }
}
