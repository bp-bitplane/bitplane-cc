import { Dialog, DialogBody, DialogContent, DialogTitle } from "@bitplane/ui";
import type { ReactNode, RefObject } from "react";

/** A dialog that Escape, the backdrop and `onClose` close. */
export function ModalDialog({
  title,
  wide = false,
  initialFocus,
  onClose,
  children,
}: {
  title: string;
  wide?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size={wide ? "wide" : "default"} initialFocus={initialFocus}>
        <DialogBody className="select-text">
          <DialogTitle>{title}</DialogTitle>
          {children}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
