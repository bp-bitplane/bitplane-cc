import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "./context-menu";

const meta: Meta = { title: "Primitives/ContextMenu" };
export default meta;

export const Default: StoryObj = {
  render: () => (
    <ContextMenu>
      <ContextMenuTrigger className="flex h-24 w-72 items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground">
        Right-click here
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem>
          Open <ContextMenuShortcut>↵</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem>Open in VS Code</ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem>Copy path</ContextMenuItem>
        <ContextMenuItem disabled>Copy relative path</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  ),
};
