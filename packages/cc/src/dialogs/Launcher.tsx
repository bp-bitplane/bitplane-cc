import { AdjutantIcon, CommandPalette, KindIcon } from "@bitplane/ui/patterns";
import type { LauncherItem } from "../shell/launcherView";

/** What can be started in a plane: type to filter, ↑/↓ to move, Enter to start. */
export function Launcher({
  planeId,
  items,
  onClose,
  onPick,
}: {
  planeId: string;
  items: readonly LauncherItem[];
  onClose: () => void;
  onPick: (item: LauncherItem) => void;
}) {
  const label = `Start in ${planeId}`;
  return (
    <CommandPalette
      open
      onOpenChange={(open) => !open && onClose()}
      label={label}
      placeholder={`${label}…`}
      emptyText="Nothing matches"
      groups={[
        {
          id: "start",
          items: items.map((item) => ({
            id: item.id,
            label: item.label,
            icon:
              item.adjutant && item.kind ? (
                <AdjutantIcon kind={item.kind} />
              ) : (
                <KindIcon kind={item.kind} />
              ),
            disabled: item.disabled,
            reason: item.reason,
          })),
        },
      ]}
      onPick={({ id }) => {
        const item = items.find((i) => i.id === id);
        if (item) onPick(item);
      }}
    />
  );
}
