import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Alert } from "#components/alert";
import { Button, IconButton } from "#components/button";
import type { Tone } from "./tone";

export interface BannerAction {
  label: string;
  onClick: () => void;
}

/** A full-width strip under the tab bar for daemon, plane and agent problems. */
export function Banner({
  tone,
  children,
  actions = [],
  hint,
  onDismiss,
}: {
  tone: Exclude<Tone, "pending">;
  children: ReactNode;
  actions?: BannerAction[];
  /** Shown in place of an action cc can't offer, e.g. a restart on a user-run daemon. */
  hint?: ReactNode;
  onDismiss?: () => void;
}) {
  return (
    <Alert
      variant={tone}
      role="alert"
      className="items-center gap-2 rounded-none border-0 border-b px-3 py-2"
    >
      <span className="flex-1">{children}</span>
      {actions.map((action) => (
        <Button
          key={action.label}
          variant="link"
          onClick={action.onClick}
          className="text-current underline"
        >
          {action.label}
        </Button>
      ))}
      {hint && <span className="italic">{hint}</span>}
      {onDismiss && (
        <IconButton
          size="icon-xs"
          label="Dismiss"
          onClick={onDismiss}
          className="text-current hover:not-disabled:text-current"
        >
          <X />
        </IconButton>
      )}
    </Alert>
  );
}
