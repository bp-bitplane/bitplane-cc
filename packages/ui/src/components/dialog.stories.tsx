import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "./dialog";

const meta: Meta = { title: "Primitives/Dialog" };
export default meta;

export const Confirm: StoryObj = {
  render: () => (
    <Dialog defaultOpen>
      <DialogTrigger render={<Button variant="outline" />}>Close session…</DialogTrigger>
      <DialogContent>
        <DialogBody>
          <DialogTitle>Close session?</DialogTitle>
          <DialogDescription>
            <code className="font-mono">vim</code> is still running.
          </DialogDescription>
          <DialogFooter>
            <DialogClose render={<Button />}>Cancel</DialogClose>
            <DialogClose render={<Button variant="danger" />}>Close</DialogClose>
          </DialogFooter>
        </DialogBody>
      </DialogContent>
    </Dialog>
  ),
};

export const Wide: StoryObj = {
  render: () => (
    <Dialog defaultOpen>
      <DialogTrigger render={<Button variant="outline" />}>Post-create log</DialogTrigger>
      <DialogContent size="wide">
        <DialogBody>
          <DialogTitle>Post-create script failed</DialogTitle>
          <pre className="m-0 h-40 overflow-auto rounded-md border bg-background p-2 font-mono text-sm select-text">
            {"$ pnpm install\nERR_PNPM_FETCH_404  GET https://registry…\nexit 1"}
          </pre>
          <DialogFooter>
            <DialogClose render={<Button variant="primary" />}>OK</DialogClose>
          </DialogFooter>
        </DialogBody>
      </DialogContent>
    </Dialog>
  ),
};
