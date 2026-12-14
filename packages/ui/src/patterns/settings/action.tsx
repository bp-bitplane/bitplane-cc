import type { ReactNode } from "react";
import { Button } from "#components/button";
import { useLocked } from "./parts";

/** A button laid out like a field: optional label and description above it. */
export function SettingsAction({
  label,
  description,
  action,
  tone = "default",
  disabled = false,
  locked,
  onAction,
}: {
  label?: string;
  description?: ReactNode;
  action: string;
  tone?: "default" | "primary" | "destructive";
  disabled?: boolean;
  locked?: boolean;
  onAction?: () => void;
}) {
  const isLocked = useLocked(locked);
  return (
    <div className="flex flex-col items-start gap-1.5">
      {(label || description) && (
        <div className="flex flex-col gap-0.5">
          {label && <div className="font-semibold">{label}</div>}
          {description && <p className="m-0 text-sm text-faint-foreground">{description}</p>}
        </div>
      )}
      <Button variant={VARIANT[tone]} disabled={disabled || isLocked} onClick={onAction}>
        {action}
      </Button>
    </div>
  );
}

const VARIANT = { default: "outline", primary: "primary", destructive: "danger" } as const;
