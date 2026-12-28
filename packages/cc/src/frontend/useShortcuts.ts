import { useEffect, useRef } from "react";
import { type Action, matchShortcut, type Platform } from "./keymap";

/** What each bound shortcut does; `digit` is 1–9 for `tabN` and `planeN`. */
export type ShortcutHandlers = Partial<Record<Action, (digit: number) => void>>;

/**
 * Catch app shortcuts in the capture phase, before the terminal sees them; every
 * other key, and every shortcut without a handler, goes on to the page or the browser.
 */
export function useShortcuts(platform: Platform, handlers: ShortcutHandlers): void {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const match = matchShortcut(platform, event);
      const handler = match && latest.current[match.action];
      if (!match || !handler) return;
      event.preventDefault();
      event.stopPropagation();
      handler(match.digit ?? 1);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [platform]);
}
