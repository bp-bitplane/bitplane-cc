import type { TerminalHandle } from "@wterm/react";
import type { TerminalSink } from "../../backend/state/Attachments";

// A full reset, then erasing the scrollback: a snapshot redraws both.
export const RESET = "\x1bc\x1b[3J";

// Draws an attachment's frames on `handle`.
export function sinkOf(handle: TerminalHandle): TerminalSink {
  return { reset: () => handle.write(RESET), write: (data) => handle.write(data) };
}
