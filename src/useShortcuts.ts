import { useEffect } from "react";
import { type Match, matchShortcut } from "./keymap";
import { toggleSettings } from "./store/settings";
import {
  closeActiveTab,
  cyclePlane,
  cycleTab,
  goToPlane,
  goToTab,
  openCreateDialog,
  openLauncher,
  refresh,
  selectTool,
  togglePalette,
  toggleSidebarView,
  toggleToolPanel,
  useStore,
  zoom,
} from "./store/store";

/**
 * Catch app shortcuts in the capture phase, before wterm sees them; every
 * other key reaches the focused terminal untouched.
 */
export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const match = matchShortcut(useStore.getState().platform, event);
      if (!match) return;
      event.preventDefault();
      event.stopPropagation();
      run(match);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
}

export function run({ action, digit = 1 }: Match): void {
  switch (action) {
    case "newTab":
      openLauncher();
      break;
    case "closeTab":
      closeActiveTab();
      break;
    case "nextTab":
      cycleTab(1);
      break;
    case "prevTab":
      cycleTab(-1);
      break;
    case "tabN":
      goToTab(digit);
      break;
    case "nextPlane":
      cyclePlane(1);
      break;
    case "prevPlane":
      cyclePlane(-1);
      break;
    case "planeN":
      goToPlane(digit);
      break;
    case "palette":
      togglePalette();
      break;
    case "createPlane":
      openCreateDialog();
      break;
    case "refresh":
      void refresh();
      break;
    case "sidebarView":
      toggleSidebarView();
      break;
    case "toolPanel":
      toggleToolPanel();
      break;
    case "sourceControl":
      selectTool("sourceControl");
      break;
    case "files":
      selectTool("files");
      break;
    case "zoomIn":
      zoom(1);
      break;
    case "zoomOut":
      zoom(-1);
      break;
    case "zoomReset":
      zoom(0);
      break;
    case "settings":
      toggleSettings();
      break;
    case "blockReload":
      break;
  }
}
