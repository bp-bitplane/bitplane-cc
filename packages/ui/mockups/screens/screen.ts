import type { ReactNode } from "react";

export interface Screen {
  /** The URL hash, e.g. `main/no-planes`. */
  id: string;
  group: string;
  title: string;
  render: () => ReactNode;
}
