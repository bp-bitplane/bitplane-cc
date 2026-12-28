import { useEffect, useState } from "react";
import type { Platform } from "./keymap";

/** Whether the modifier of the go-to-tab shortcut (⌘ on macOS) is held down. */
export function useNumbersShown(platform: Platform): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const update = (e: KeyboardEvent) =>
      setHeld(platform === "mac" ? e.metaKey : e.ctrlKey && e.altKey);
    const release = () => setHeld(false);
    window.addEventListener("keydown", update, true);
    window.addEventListener("keyup", update, true);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", update, true);
      window.removeEventListener("keyup", update, true);
      window.removeEventListener("blur", release);
    };
  }, [platform]);
  return held;
}
