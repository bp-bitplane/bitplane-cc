import { renderHook } from "@testing-library/react";
import type { PlaneToolsData, ToolTarget } from "../../backend/state/PlaneTools";
import { useShownPlaneTools } from "./useShownPlaneTools";

const alpha: ToolTarget = { planeId: "alpha", root: "/planes/alpha", members: [] };
const beta: ToolTarget = { planeId: "beta", root: "/planes/beta", members: [] };

const data = (target: ToolTarget | null) => ({ target }) as PlaneToolsData;

function mount(initial: Props) {
  const show = vi.fn();
  const hook = renderHook(
    (props: Props) => useShownPlaneTools(props.hostId, props.target, props.data, show),
    {
      initialProps: initial,
    },
  );
  return { show, ...hook };
}

interface Props {
  hostId: string | undefined;
  target: ToolTarget | null;
  data: PlaneToolsData | undefined;
}

it("shows the plane once, however its data catches up", () => {
  const { show, rerender } = mount({ hostId: "box", target: alpha, data: data(null) });
  rerender({ hostId: "box", target: { ...alpha }, data: data(alpha) });

  expect(show.mock.calls).toEqual([[{ hostId: "box", target: alpha }]]);
});

it("switches planes on a host without showing nothing in between", () => {
  const { show, rerender } = mount({ hostId: "box", target: alpha, data: data(alpha) });
  rerender({ hostId: "box", target: beta, data: data(alpha) });

  expect(show.mock.calls).toEqual([
    [{ hostId: "box", target: alpha }],
    [{ hostId: "box", target: beta }],
  ]);
});

it("shows nothing once there's no plane, on a host change and on unmount", () => {
  const { show, rerender, unmount } = mount({ hostId: "box", target: alpha, data: data(alpha) });
  rerender({ hostId: "box", target: null, data: data(alpha) });
  rerender({ hostId: "box", target: alpha, data: data(null) });
  rerender({ hostId: "other", target: beta, data: data(null) });
  unmount();

  expect(show.mock.calls).toEqual([
    [{ hostId: "box", target: alpha }],
    [{ hostId: "box", target: null }],
    [{ hostId: "box", target: alpha }],
    [{ hostId: "box", target: null }],
    [{ hostId: "other", target: beta }],
    [{ hostId: "other", target: null }],
  ]);
});

it("shows the plane again when the host's data lost it", () => {
  const { show, rerender } = mount({ hostId: "box", target: alpha, data: data(alpha) });
  rerender({ hostId: "box", target: alpha, data: data(null) });

  expect(show.mock.calls).toEqual([
    [{ hostId: "box", target: alpha }],
    [{ hostId: "box", target: alpha }],
  ]);
});
