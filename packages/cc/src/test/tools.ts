import type { GitStatus } from "@bitplane/protocol/schema";
import type { Repo } from "../backend/state/PlaneTools";

// A repo of the `alpha` plane, read with `status` over a clean `main`.
export function repo(name: string, status: Partial<GitStatus> = {}): Repo {
  return {
    name,
    path: `/planes/alpha/projects/${name}`,
    state: {
      kind: "ready",
      status: {
        head: { kind: "branch", name: "main" },
        tracking: null,
        staged: [],
        unstaged: [],
        untracked: [],
        ...status,
      },
    },
  };
}
