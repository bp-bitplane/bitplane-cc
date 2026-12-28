import type { ToolTarget } from "../../backend/state/PlaneTools";
import type { PlaneView } from "../shell/daemonView";
import type { MainView } from "../shell/mainView";

export type ToolPanelScreen = "empty" | "gone" | "creating";

export interface ToolPanelView {
  // Shown instead of the tool; null when the tool shows `target`.
  readonly screen: ToolPanelScreen | null;
  // The selected plane, for the notices.
  readonly planeId: string | null;
  readonly target: ToolTarget | null;
}

// The selected plane's tools, or why the panel can't show them.
export function toolPanelView(main: MainView, plane: PlaneView | undefined): ToolPanelView {
  const planeId = "planeId" in main ? main.planeId : null;
  switch (main.screen) {
    case "creating":
    case "createFailed":
      return { screen: "creating", planeId, target: null };
    case "gone":
      return { screen: "gone", planeId, target: null };
    case "tabs":
    case "noSessions":
      if (!plane) return { screen: "empty", planeId, target: null };
      if (plane.kind === "gone") return { screen: "gone", planeId, target: null };
      return {
        screen: null,
        planeId,
        target: { planeId: plane.id, root: plane.root, members: plane.members },
      };
    default:
      return { screen: "empty", planeId: null, target: null };
  }
}
