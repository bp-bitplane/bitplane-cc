import { createContext, useContext } from "react";

/** Where dialogs, popovers and menus portal to; unset means document.body. */
export const PortalContainer = createContext<HTMLElement | null>(null);

export function usePortalContainer(): HTMLElement | undefined {
  return useContext(PortalContainer) ?? undefined;
}
