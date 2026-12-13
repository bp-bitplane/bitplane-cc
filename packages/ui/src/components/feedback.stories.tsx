import type { Meta, StoryObj } from "@storybook/react-vite";
import { TriangleAlert } from "lucide-react";
import { Alert } from "./alert";
import { Badge } from "./badge";

const meta: Meta = { title: "Primitives/Alert and Badge" };
export default meta;

export const Alerts: StoryObj = {
  render: () => (
    <div className="flex w-120 flex-col gap-2">
      <Alert variant="warning">Restarting the session daemon…</Alert>
      <Alert variant="destructive">Couldn't start the session daemon.</Alert>
      <Alert variant="info">A newer session daemon is waiting.</Alert>
      <Alert variant="success">Saved.</Alert>
    </div>
  ),
};

export const Badges: StoryObj = {
  render: () => (
    <div className="flex items-center gap-1.5">
      <Badge variant="count">3</Badge>
      <Badge variant="warning" aria-label="2 findings">
        <TriangleAlert className="size-3" /> 2
      </Badge>
      <Badge>draft</Badge>
      <Badge variant="destructive">gone</Badge>
      <Badge variant="primary">creating</Badge>
    </div>
  ),
};
