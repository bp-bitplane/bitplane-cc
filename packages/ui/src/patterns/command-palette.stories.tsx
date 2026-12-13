import type { Meta, StoryObj } from "@storybook/react-vite";
import { CommandPalette } from "./command-palette";
import { PLANES } from "./fixtures";
import { KindIcon } from "./kind-icon";
import { PlaneBadges } from "./plane-badges";

const meta: Meta = { title: "Patterns/Command palette" };
export default meta;

export const Palette: StoryObj = {
  name: "Palette (⌘P)",
  render: () => (
    <CommandPalette
      open
      label="Switch to plane"
      placeholder="Switch to plane…"
      onPick={() => {}}
      groups={[
        {
          id: "planes",
          items: PLANES.map((plane) => ({
            id: plane.id,
            label: plane.id,
            detail: (
              <PlaneBadges
                kind={plane.kind}
                findings={plane.findings}
                sessionCount={plane.tabs.length}
              />
            ),
          })),
        },
        {
          id: "actions",
          label: "Resume",
          items: [
            { id: "r1", label: "Resume agent session Review MR in bitplane-git-graph" },
            { id: "r2", label: "Resume agent session Fix login in fix-login" },
          ],
        },
      ]}
    />
  ),
};

export const Launcher: StoryObj = {
  name: "Launcher (⌘T)",
  render: () => (
    <CommandPalette
      open
      label="New session"
      placeholder="New session…"
      onPick={() => {}}
      groups={[
        {
          id: "kinds",
          items: [
            { id: "terminal", label: "Terminal", icon: <KindIcon kind={null} />, shortcut: "⌘T" },
            { id: "claude", label: "Claude", icon: <KindIcon kind="claude" /> },
            {
              id: "codex",
              label: "codex",
              icon: <KindIcon kind="codex" />,
              disabled: true,
              reason: "codex isn't on PATH",
            },
          ],
        },
        {
          id: "resume",
          label: "Resume in this plane",
          items: [{ id: "r1", label: "Refactor theme", icon: <KindIcon kind="claude" /> }],
        },
      ]}
    />
  ),
};
