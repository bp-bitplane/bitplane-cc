import type { Meta, StoryObj } from "@storybook/react-vite";
import { FolderTree, GitBranch, Plus, RefreshCw, Settings } from "lucide-react";
import { Button, IconButton } from "./button";

const meta: Meta<typeof Button> = { title: "Primitives/Button", component: Button };
export default meta;

export const Variants: StoryObj = {
  render: () => (
    <div className="flex flex-col gap-4">
      {(["default", "sm"] as const).map((size) => (
        <div key={size} className="flex items-center gap-2">
          <Button variant="primary" size={size}>
            Create plane
          </Button>
          <Button size={size}>Cancel</Button>
          <Button variant="outline" size={size}>
            View log
          </Button>
          <Button variant="danger" size={size}>
            Close session
          </Button>
          <Button variant="link" size={size}>
            Add path…
          </Button>
          <Button variant="primary" size={size} disabled>
            Disabled
          </Button>
        </div>
      ))}
    </div>
  ),
};

export const IconButtons: StoryObj = {
  render: () => (
    <div className="flex items-center gap-6">
      <div className="flex items-center gap-1">
        <IconButton size="icon-xs" label="Settings">
          <Settings />
        </IconButton>
        <span className="text-xs text-muted-foreground">icon-xs · sidebar footer</span>
      </div>
      <div className="flex items-center gap-0.5">
        <IconButton label="Refresh">
          <RefreshCw />
        </IconButton>
        <IconButton label="Create plane">
          <Plus />
        </IconButton>
        <span className="ml-1 text-xs text-muted-foreground">icon · panel headers</span>
      </div>
      <div className="flex items-center gap-1">
        <IconButton size="icon-lg" label="Source control" aria-pressed>
          <GitBranch />
        </IconButton>
        <IconButton size="icon-lg" label="Files">
          <FolderTree />
        </IconButton>
        <IconButton size="icon-lg" label="Files" disabled>
          <FolderTree />
        </IconButton>
        <span className="text-xs text-muted-foreground">icon-lg · tool bar</span>
      </div>
    </div>
  ),
};
