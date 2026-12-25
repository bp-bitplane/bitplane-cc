import { CommandPalette, KindIcon, PlaneBadges } from "@bitplane/ui/patterns";
import type { PaletteAction, PaletteGroup } from "./paletteView";

/** ⌘P: filter planes and commands by substring, ↑/↓ to move, Enter to pick. */
export function Palette({
  groups,
  onClose,
  onPick,
}: {
  groups: readonly PaletteGroup[];
  onClose: () => void;
  onPick: (action: PaletteAction) => void;
}) {
  const items = groups.flatMap((group) => group.items);
  return (
    <CommandPalette
      open
      onOpenChange={(open) => !open && onClose()}
      label="Switch to plane"
      placeholder="Switch to plane…"
      emptyText="No plane matches"
      groups={groups
        .filter((group) => group.items.length > 0)
        .map((group) => ({
          id: group.id,
          label: group.label,
          items: group.items.map((item) => ({
            id: item.id,
            label: item.label,
            shortcut: item.shortcut,
            icon: item.kind !== undefined ? <KindIcon kind={item.kind} /> : undefined,
            detail: item.badges && (
              <PlaneBadges
                kind={item.badges.kind}
                findings={[...item.badges.findings]}
                sessionCount={item.badges.sessionCount}
              />
            ),
          })),
        }))}
      onPick={({ id }) => {
        const item = items.find((i) => i.id === id);
        if (item) onPick(item.action);
      }}
    />
  );
}
