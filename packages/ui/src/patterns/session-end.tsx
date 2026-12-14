import { useEffect, useRef } from "react";
import { Button } from "#components/button";

/** The strip under a shell session that exited or failed to start. */
export function ExitedBar({
  message,
  failed = false,
  gone = false,
  onRestart,
  onClose,
}: {
  message: string;
  failed?: boolean;
  gone?: boolean;
  onRestart?: () => void;
  onClose?: () => void;
}) {
  return (
    <div
      role="status"
      className="flex shrink-0 items-center gap-2 border-t bg-panel px-3 py-2 font-mono text-sm"
    >
      <span className="flex-1 text-muted-foreground">{message}</span>
      <Button
        variant="primary"
        size="sm"
        disabled={gone}
        title={gone ? GONE : undefined}
        onClick={onRestart}
      >
        {failed ? "Retry" : "Restart"}
      </Button>
      <Button size="sm" onClick={onClose}>
        Close
      </Button>
    </div>
  );
}

/**
 * The card over an agent terminal whose agent exited or couldn't start. `detail` follows the
 * title on screen but not in its accessible name; Escape is OK.
 */
export function AgentOverlay({
  title,
  detail,
  error,
  actionLabel,
  gone = false,
  autoFocus = false,
  onAction,
  onOk,
}: {
  title: string;
  detail?: string;
  error?: string;
  actionLabel: "Resume" | "Start again" | "Retry";
  gone?: boolean;
  /** Focuses OK whenever this turns true. */
  autoFocus?: boolean;
  onAction?: () => void;
  onOk?: () => void;
}) {
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (autoFocus) ok.current?.focus();
  }, [autoFocus]);
  return (
    <div
      role="alertdialog"
      aria-label={title}
      className="absolute inset-0 z-10 flex items-center justify-center bg-overlay p-4"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onOk?.();
      }}
    >
      <div className="max-w-110 rounded-lg border border-input bg-panel px-4 py-4 shadow-lg">
        <p className="m-0 font-semibold">
          {title}
          {detail}
        </p>
        {error && (
          <p className="mt-2 mb-0 font-mono text-sm break-all text-muted-foreground">{error}</p>
        )}
        <div className="flex justify-end gap-2 pt-3">
          <Button disabled={gone} title={gone ? GONE : undefined} onClick={onAction}>
            {actionLabel}
          </Button>
          <Button ref={ok} variant="primary" onClick={onOk}>
            OK
          </Button>
        </div>
      </div>
    </div>
  );
}

const GONE = "The plane is gone";
