import type { MenuEntry } from "./menu";

const noop = () => {};

export const PLANE_MENU: MenuEntry[] = [{ label: "Duplicate plane…", run: noop }];

export const FILE_MENU: MenuEntry[] = [
  { label: "Open", run: noop },
  { label: "Open in VS Code", run: noop },
  "separator",
  { label: "Copy path", run: noop },
  { label: "Copy relative path", run: noop },
];

export const FOLDER_MENU: MenuEntry[] = [
  { label: "Copy path", run: noop },
  { label: "Copy relative path", run: noop },
];
