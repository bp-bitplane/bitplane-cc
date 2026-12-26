// The file tabs opened from the tool panel, per plane and in memory only. They show
// no file yet, and each stays open as its own tab: none opens as the plane's preview.

// `index` and `worktree` show a change's staged or unstaged side, `file` the file as it is.
export type FileTabMode = "index" | "worktree" | "file";

export interface FileTab {
  readonly path: string;
  readonly mode: FileTabMode;
}

export interface PlaneFileTabs {
  readonly tabs: readonly FileTab[];
  // The active file tab's key; null when one of the plane's sessions is active instead.
  readonly active: string | null;
}

export interface PlaneRef {
  readonly hostId: string;
  readonly planeId: string;
}

// Keyed by host and plane.
export type FileTabs = ReadonlyMap<string, PlaneFileTabs>;

export const fileTabKey = (tab: FileTab) => `${tab.mode}:${tab.path}`;

export const planeFileTabs = (tabs: FileTabs, plane: PlaneRef): PlaneFileTabs =>
  tabs.get(planeKey(plane)) ?? NONE;

// Opens `tab` and makes it active, or focuses it when it's already open.
export const openFileTab = (tabs: FileTabs, plane: PlaneRef, tab: FileTab): FileTabs => {
  const current = planeFileTabs(tabs, plane);
  const key = fileTabKey(tab);
  const open = current.tabs.some((t) => fileTabKey(t) === key);
  return put(tabs, plane, { tabs: open ? current.tabs : [...current.tabs, tab], active: key });
};

export const activateFileTab = (tabs: FileTabs, plane: PlaneRef, key: string | null): FileTabs => {
  const current = planeFileTabs(tabs, plane);
  if (key !== null && !current.tabs.some((t) => fileTabKey(t) === key)) return tabs;
  return put(tabs, plane, { ...current, active: key });
};

// Closing the active tab activates its right neighbour, else its left one.
export const closeFileTab = (tabs: FileTabs, plane: PlaneRef, key: string): FileTabs => {
  const current = planeFileTabs(tabs, plane);
  const index = current.tabs.findIndex((t) => fileTabKey(t) === key);
  if (index < 0) return tabs;
  const rest = current.tabs.filter((_, i) => i !== index);
  if (current.active !== key) return put(tabs, plane, { ...current, tabs: rest });
  const next = rest[index] ?? rest[index - 1];
  return put(tabs, plane, { tabs: rest, active: next ? fileTabKey(next) : null });
};

// What a file tab is called: its file's name, and which side of a change it shows.
export function fileTabTitle(tab: FileTab): string {
  const name = tab.path.slice(tab.path.lastIndexOf("/") + 1);
  switch (tab.mode) {
    case "index":
      return `${name} (Index)`;
    case "worktree":
      return `${name} (Working Tree)`;
    case "file":
      return name;
  }
}
const NONE: PlaneFileTabs = { tabs: [], active: null };

const planeKey = ({ hostId, planeId }: PlaneRef) => `${hostId}\0${planeId}`;

const put = (tabs: FileTabs, plane: PlaneRef, value: PlaneFileTabs): FileTabs => {
  const next = new Map(tabs);
  if (value.tabs.length === 0) next.delete(planeKey(plane));
  else next.set(planeKey(plane), value);
  return next;
};
