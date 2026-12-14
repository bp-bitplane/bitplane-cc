import { Dialog, DialogBody, DialogContent, DialogTitle } from "@bitplane/ui";
import type { ReactNode, RefObject } from "react";
import { closeDialog } from "../store/store";

/** A store dialog: open while it is the store's, closed by Escape, the backdrop or `closeDialog`. */
export function StoreDialog({
  title,
  wide = false,
  initialFocus,
  children,
}: {
  title: string;
  wide?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && closeDialog()}>
      <DialogContent size={wide ? "wide" : "default"} initialFocus={initialFocus}>
        <DialogBody className="select-text">
          <DialogTitle>{title}</DialogTitle>
          {children}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
