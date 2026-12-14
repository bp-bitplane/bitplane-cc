import { type CommandItem, CommandPalette } from "@bitplane/ui/patterns";
import { planeName } from "../store/hosts";
import { resumableAgents, sessionsOf } from "../store/selectors";
import { closeDialog, resumeAgent, selectPlane, useStore } from "../store/store";
import { PlaneBadges } from "../ui/Badges";

/** ⌘P: filter plane ids and actions by substring, ↑/↓ to move, Enter to pick. */
export function Palette() {
  const planes = useStore((s) => s.planes);
  const sessions = useStore((s) => s.sessions);
  const agents = useStore((s) => s.agents);
  const actions = resumableAgents({ agents, planes }).map(({ agent, planeId }) => ({
    item: {
      id: `resume:${agent.agentSession}`,
      label: `Resume agent session ${agent.name ?? agent.agentSession} in ${planeName(planeId)}`,
    },
    run: () => void resumeAgent(agent, planeId),
  }));
  const pick = (item: CommandItem) => {
    const action = actions.find((a) => a.item.id === item.id);
    if (action) return action.run();
    closeDialog();
    selectPlane(item.id);
  };
  return (
    <CommandPalette
      open
      onOpenChange={(open) => !open && closeDialog()}
      label="Switch to plane"
      placeholder="Switch to plane…"
      emptyText="No plane matches"
      groups={[
        {
          id: "planes",
          items: planes.planes.map((plane) => ({
            id: plane.id,
            label: plane.id,
            detail: (
              <PlaneBadges plane={plane} sessionCount={sessionsOf({ sessions }, plane.id).length} />
            ),
          })),
        },
        { id: "actions", items: actions.map((a) => a.item) },
      ]}
      onPick={pick}
    />
  );
}
