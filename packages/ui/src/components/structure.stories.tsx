import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronRight } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./collapsible";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "./resizable";
import { ScrollArea } from "./scroll-area";
import { Separator } from "./separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

const meta: Meta = { title: "Primitives/Structure" };
export default meta;

export const TabsUnderline: StoryObj = {
  name: "Tabs",
  render: () => (
    <Tabs defaultValue="empty" className="w-96">
      <TabsList>
        <TabsTrigger value="empty">Empty</TabsTrigger>
        <TabsTrigger value="projects">From projects</TabsTrigger>
      </TabsList>
      <TabsContent value="empty">A plane with no members.</TabsContent>
      <TabsContent value="projects">Pick projects to add as members.</TabsContent>
    </Tabs>
  ),
};

export const CollapsibleSection: StoryObj = {
  name: "Collapsible",
  render: () => (
    <Collapsible defaultOpen className="w-72">
      <CollapsibleTrigger className="group flex w-full cursor-pointer items-center gap-1 text-sm font-semibold">
        <ChevronRight className="size-3.5 transition-transform group-data-panel-open:rotate-90" />
        bitplane-cc
      </CollapsibleTrigger>
      <CollapsibleContent className="pl-5 font-mono text-sm text-muted-foreground">
        <div>M src/theme.css</div>
        <div>A packages/ui/package.json</div>
      </CollapsibleContent>
    </Collapsible>
  ),
};

export const ScrollAndSeparator: StoryObj = {
  name: "ScrollArea and Separator",
  render: () => (
    <div className="flex h-40 w-72 flex-col rounded-md border">
      <ScrollArea className="flex-1">
        {Array.from({ length: 30 }, (_, i) => `plane-${i + 1}`).map((name) => (
          <div key={name} className="px-3 py-1 text-sm">
            {name}
          </div>
        ))}
      </ScrollArea>
      <Separator />
      <div className="px-3 py-1.5 font-mono text-xs text-faint-foreground">~/planes</div>
    </div>
  ),
};

export const EnvTable: StoryObj = {
  name: "Table",
  render: () => (
    <Table className="w-120">
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Value</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell className="font-mono">EDITOR</TableCell>
          <TableCell className="font-mono">nvim</TableCell>
        </TableRow>
        <TableRow>
          <TableCell className="font-mono">AWS_PROFILE</TableCell>
          <TableCell className="font-mono">dev</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  ),
};

export const Resizable: StoryObj = {
  render: () => (
    <div className="h-48 w-150 rounded-md border">
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize="30%" minSize="20%" className="bg-sidebar p-3 text-sm">
          Sidebar
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel className="p-3 text-sm">Main area</ResizablePanel>
      </ResizablePanelGroup>
    </div>
  ),
};
