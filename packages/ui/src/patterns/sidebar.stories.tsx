import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronsDownUp, ChevronsUpDown, Plus, RefreshCw } from "lucide-react";
import { IconButton } from "#components/button";
import { HOSTS, PLANES } from "./fixtures";
import { PanelHeader } from "./panel-header";
import { PlaneRow } from "./plane-row";

const meta: Meta = { title: "Patterns/Sidebar", parameters: { layout: "fullscreen" } };
export default meta;

const headerActions = (
  <>
    <IconButton label="Expand all">
      <ChevronsUpDown />
    </IconButton>
    <IconButton label="Collapse all">
      <ChevronsDownUp />
    </IconButton>
    <IconButton label="Refresh">
      <RefreshCw />
    </IconButton>
    <IconButton label="Create plane">
      <Plus />
    </IconButton>
  </>
);

export const PlaneRows: StoryObj = {
  render: () => (
    <aside className="flex h-screen w-70 flex-col border-r bg-panel">
      <PanelHeader title="Planes" actions={headerActions} />
      <nav aria-label="Planes" className="flex-1 overflow-auto py-1.5">
        {PLANES.map((plane, i) => (
          <PlaneRow
            key={plane.id}
            id={plane.id}
            kind={plane.kind}
            hostColour={HOSTS.find((h) => h.id === plane.host)?.colour}
            findings={plane.findings}
            tabs={plane.tabs}
            selected={i === 0}
            expanded={i === 0 || i === 3}
            currentTabId="s2"
            onCloseTab={() => {}}
          />
        ))}
      </nav>
    </aside>
  ),
};

export const NumberedTabs: StoryObj = {
  name: "Plane row, ⌘ held",
  render: () => (
    <aside className="w-70 bg-panel py-1.5">
      <PlaneRow
        id={PLANES[0]?.id ?? ""}
        tabs={PLANES[0]?.tabs}
        selected
        expanded
        currentTabId="s1"
        numbered
      />
    </aside>
  ),
};

export const MacTitlebar: StoryObj = {
  name: "Header with traffic-light inset",
  render: () => (
    <aside className="w-70 bg-panel">
      <PanelHeader trafficLightInset actions={headerActions} />
    </aside>
  ),
};
