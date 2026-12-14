import type { Meta, StoryObj } from "@storybook/react-vite";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "#components/context-menu";
import { FILE_MENU, FOLDER_MENU, PLANE_MENU } from "./fixtures";
import { ContextMenuEntries, type MenuEntry, MenuPanel } from "./menu";

const meta: Meta = { title: "Patterns/Context menus" };
export default meta;

function Target({ label, entries }: { label: string; entries: MenuEntry[] }) {
  return (
    <ContextMenu>
      <ContextMenuTrigger className="flex h-16 w-56 items-center justify-center rounded-md border border-dashed font-mono text-sm text-muted-foreground">
        {label}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuEntries entries={entries} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

export const RightClick: StoryObj = {
  name: "Right-click (outside Tauri)",
  render: () => (
    <div className="flex gap-3">
      <Target label="bitplane-cc-refactor" entries={PLANE_MENU} />
      <Target label="src/theme.css" entries={FILE_MENU} />
      <Target label="src/" entries={FOLDER_MENU} />
    </div>
  ),
};

export const Panels: StoryObj = {
  name: "Static panels (Files tool)",
  render: () => (
    <div className="flex items-start gap-3">
      <MenuPanel aria-label="Plane" entries={PLANE_MENU} />
      <MenuPanel aria-label="File" entries={FILE_MENU} />
      <MenuPanel aria-label="Folder" entries={FOLDER_MENU} />
    </div>
  ),
};
