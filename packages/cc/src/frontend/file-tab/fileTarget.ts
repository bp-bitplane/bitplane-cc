import type { FileTarget } from "../../backend/files/fileContents";
import { type PlaneToolsData, repoPaths } from "../../backend/state/PlaneTools";

// What the shown plane's file tabs read against; undefined while its git status loads.
export function fileTargetOf(data: PlaneToolsData | undefined): FileTarget | undefined {
  const target = data?.target;
  if (!target || data.sourceControl.kind === "loading") return undefined;
  if (data.sourceControl.kind === "error") {
    const error = data.sourceControl.message;
    return {
      root: target.root,
      repos: repoPaths(target).map((path) => ({ path, status: undefined, error })),
    };
  }
  return {
    root: target.root,
    repos: data.sourceControl.repos.map(({ path, state }) => {
      if (state.kind === "failed") return { path, status: undefined, error: state.message };
      return { path, status: state.kind === "ready" ? state.status : null };
    }),
  };
}
