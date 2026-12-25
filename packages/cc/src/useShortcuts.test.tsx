import { renderHook } from "@testing-library/react";
import { useShortcuts } from "./useShortcuts";

it("runs a bound shortcut and keeps its key from the page", () => {
  const palette = vi.fn();
  const planeN = vi.fn();
  renderHook(() => useShortcuts("mac", { palette, planeN }));

  const event = press("KeyP", { metaKey: true });
  expect(palette).toHaveBeenCalledTimes(1);
  expect(event.defaultPrevented).toBe(true);

  press("Digit3", { metaKey: true, altKey: true });
  expect(planeN).toHaveBeenCalledWith(3);
});

it("leaves an unbound shortcut and every other key to the page", () => {
  renderHook(() => useShortcuts("mac", {}));

  expect(press("KeyR", { metaKey: true }).defaultPrevented).toBe(false);
  expect(press("KeyC", { ctrlKey: true }).defaultPrevented).toBe(false);
});

function press(code: string, modifiers: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { code, cancelable: true, ...modifiers });
  window.dispatchEvent(event);
  return event;
}
