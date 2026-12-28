import { useEffect, useRef } from "react";
import type { PlaneToolsData, ToolTarget } from "../../backend/state/PlaneTools";

// Shows `target` in the host's tool data, and nothing once there's no target, the host
// changes or the panel unmounts. `data` is the host's tool data: a daemon state made
// anew, for a host added again, has lost the target and is shown it again.
export function useShownPlaneTools(
  hostId: string | undefined,
  target: ToolTarget | null,
  data: PlaneToolsData | undefined,
  show: (params: { hostId: string; target: ToolTarget | null }) => void,
) {
  const key = target && JSON.stringify(target);
  const dataKey = data?.target ? JSON.stringify(data.target) : null;
  const latest = useRef(target);
  latest.current = target;
  // The target last sent to `hostId`, and whether its data has held it since.
  const sent = useRef<string | null>(null);
  const held = useRef(false);

  useEffect(() => {
    if (hostId === undefined) return;
    return () => {
      sent.current = null;
      held.current = false;
      show({ hostId, target: null });
    };
  }, [hostId, show]);

  useEffect(() => {
    if (hostId === undefined) return;
    if (dataKey !== null && dataKey === sent.current) held.current = true;
    const lost = held.current && key !== null && dataKey === null;
    if (key === sent.current && !lost) return;
    sent.current = key;
    held.current = dataKey !== null && dataKey === key;
    show({ hostId, target: key === null ? null : latest.current });
  }, [hostId, key, dataKey, show]);
}
