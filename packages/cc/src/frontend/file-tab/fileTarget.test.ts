// @vitest-environment node
import type { GitStatus } from "@bitplane/protocol/schema";
import type { PlaneToolsData, SourceControlData } from "../../backend/state/PlaneTools";
import { fileTargetOf } from "./fileTarget";

const CLEAN: GitStatus = {
  head: { kind: "branch", name: "main" },
  tracking: null,
  staged: [],
  unstaged: [],
  untracked: [],
};

const data = (sourceControl: SourceControlData): PlaneToolsData => ({
  target: { planeId: "p", root: "/p", members: ["/p/api", "web"] },
  sourceControl,
  files: { listings: new Map(), error: null, errors: new Map(), expanded: undefined },
  fileVersions: new Map(),
});

it("waits while the plane's git status loads", () => {
  expect(fileTargetOf(data({ kind: "loading" }))).toBeUndefined();
  expect(fileTargetOf(undefined)).toBeUndefined();
});

it("gives each repo's status, null for a non-repo and git's message for a failed one", () => {
  const target = fileTargetOf(
    data({
      kind: "ready",
      repos: [
        { name: "api", path: "/p/api", state: { kind: "ready", status: CLEAN } },
        { name: "web", path: "/p/web", state: { kind: "missing" } },
      ],
    }),
  );

  expect(target).toEqual({
    root: "/p",
    repos: [
      { path: "/p/api", status: CLEAN },
      { path: "/p/web", status: null },
    ],
  });
  expect(
    fileTargetOf(
      data({
        kind: "ready",
        repos: [{ name: "api", path: "/p/api", state: { kind: "failed", message: "x" } }],
      }),
    )?.repos,
  ).toEqual([{ path: "/p/api", status: undefined, error: "x" }]);
});

it("gives every repo git's message when git status itself failed", () => {
  expect(fileTargetOf(data({ kind: "error", message: "boom" }))).toEqual({
    root: "/p",
    repos: [
      { path: "/p/api", status: undefined, error: "boom" },
      { path: "/p/web", status: undefined, error: "boom" },
    ],
  });
});
