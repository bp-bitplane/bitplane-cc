import type { Meta, StoryObj } from "@storybook/react-vite";
import { Info } from "lucide-react";
import { IconButton } from "./button";
import { Kbd } from "./kbd";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

const meta: Meta = { title: "Primitives/Popover and Tooltip" };
export default meta;

export const PopoverInfo: StoryObj = {
  name: "Popover",
  render: () => (
    <Popover defaultOpen>
      <PopoverTrigger render={<IconButton label="In effect" />}>
        <Info />
      </PopoverTrigger>
      <PopoverContent aria-label="PATH in effect">
        In effect: <code className="font-mono">/opt/homebrew/bin:/usr/bin:/bin</code>
      </PopoverContent>
    </Popover>
  ),
};

export const TooltipWithShortcut: StoryObj = {
  name: "Tooltip",
  render: () => (
    <TooltipProvider>
      <Tooltip defaultOpen>
        <TooltipTrigger render={<IconButton label="New session" />}>+</TooltipTrigger>
        <TooltipContent>
          New session <Kbd>⌘T</Kbd>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
};

export const Keys: StoryObj = {
  render: () => (
    <div className="flex gap-1">
      <Kbd>⌘P</Kbd>
      <Kbd>⌘T</Kbd>
      <Kbd>⌘,</Kbd>
      <Kbd>Esc</Kbd>
    </div>
  ),
};
