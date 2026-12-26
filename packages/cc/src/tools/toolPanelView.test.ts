// @vitest-environment node
import type { PlaneView } from "../shell/daemonView";
import type { MainView } from "../shell/mainView";
import { toolPanelView } from "./toolPanelView";

const selected = { hostId: "box", planeId: "feat" };
const plane: PlaneView = {
  id: "feat",
  root: "/planes/feat",
  plane: "feat",
  kind: "ready",
  findings: [],
  members: ["/planes/feat/api"],
  tabs: [],
};

it("shows the selected plane's tools, with or without sessions", () => {
  const target = { planeId: "feat", root: "/planes/feat", members: ["/planes/feat/api"] };
  for (const screen of ["tabs", "noSessions"] as const) {
    expect(toolPanelView({ screen, ...selected }, plane)).toEqual({
      screen: null,
      planeId: "feat",
      target,
    });
  }
});

it("shows a draft's tools", () => {
  expect(
    toolPanelView({ screen: "noSessions", ...selected }, { ...plane, kind: "draft" }).screen,
  ).toBeNull();
});

it("is empty without a plane", () => {
  expect(toolPanelView({ screen: "selectPlane" }, undefined)).toEqual({
    screen: "empty",
    planeId: null,
    target: null,
  });
  expect(toolPanelView({ screen: "loading", ...selected }, undefined).screen).toBe("empty");
});

it("says a gone plane is gone", () => {
  expect(toolPanelView({ screen: "gone", ...selected }, undefined)).toEqual({
    screen: "gone",
    planeId: "feat",
    target: null,
  });
  expect(toolPanelView({ screen: "tabs", ...selected }, { ...plane, kind: "gone" }).screen).toBe(
    "gone",
  );
});

it("holds tools back while a plane is created, and when its create failed", () => {
  const create = { job: { id: "j" } } as unknown as Extract<MainView, { screen: "creating" }>;
  for (const screen of ["creating", "createFailed"] as const) {
    expect(toolPanelView({ ...create, screen, ...selected }, undefined)).toEqual({
      screen: "creating",
      planeId: "feat",
      target: null,
    });
  }
});
