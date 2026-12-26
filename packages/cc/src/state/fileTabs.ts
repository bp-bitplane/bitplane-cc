// What a file tab compares: `index` is HEAD↔index, `worktree` index↔worktree (both from
// Source control), and `file` HEAD↔worktree, plain when unchanged.
export type FileTabMode = "index" | "worktree" | "file";

// A file tab: one file of a plane, as a diff or its plain contents. An unpinned tab is
// the plane's preview, which the next file opened replaces.
export interface FileTab {
  // Relative to the plane root, `/`-separated.
  readonly path: string;
  readonly mode: FileTabMode;
  readonly pinned: boolean;
}

// A file of a plane as a tab shows it: which file, and which side of it.
export type FileRef = Pick<FileTab, "path" | "mode">;

export interface PlaneFileTabs {
  readonly tabs: readonly FileTab[];
  // The active file tab's key; null when one of the plane's sessions is active instead.
  readonly active: string | null;
}

export interface PlaneRef {
  readonly hostId: string;
  readonly planeId: string;
}

// Host id → plane id → that plane's file tabs; a plane without any has no entry.
export type FileTabs = Readonly<Record<string, Readonly<Record<string, PlaneFileTabs>>>>;

export const fileTabKey = (tab: FileRef) => `${tab.mode}:${tab.path}`;

export const planeFileTabs = (tabs: FileTabs, { hostId, planeId }: PlaneRef): PlaneFileTabs =>
  tabs[hostId]?.[planeId] ?? NONE;

// Focuses the tab for `path` in `mode` when it's open; otherwise opens it as the plane's
// preview, in the old preview's place.
export const openFileTab = (tabs: FileTabs, plane: PlaneRef, file: FileRef): FileTabs => {
  const current = planeFileTabs(tabs, plane);
  const key = fileTabKey(file);
  if (current.tabs.some((t) => fileTabKey(t) === key))
    return put(tabs, plane, { ...current, active: key });
  const tab: FileTab = { path: file.path, mode: file.mode, pinned: false };
  const preview = current.tabs.findIndex((t) => !t.pinned);
  const next =
    preview === -1 ? [...current.tabs, tab] : current.tabs.map((t, i) => (i === preview ? tab : t));
  return put(tabs, plane, { tabs: next, active: key });
};

export const pinFileTab = (tabs: FileTabs, plane: PlaneRef, key: string): FileTabs => {
  const current = planeFileTabs(tabs, plane);
  if (!current.tabs.some((t) => fileTabKey(t) === key && !t.pinned)) return tabs;
  const next = current.tabs.map((t) => (fileTabKey(t) === key ? { ...t, pinned: true } : t));
  return put(tabs, plane, { ...current, tabs: next });
};

export const activateFileTab = (tabs: FileTabs, plane: PlaneRef, key: string | null): FileTabs => {
  const current = planeFileTabs(tabs, plane);
  if (current.active === key) return tabs;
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

// Host id → plane id → file tab key → whether that tab shows its Markdown rendered (true)
// or as source (false); a tab without an entry shows a plain Markdown file rendered.
export type MarkdownPreviews = Readonly<
  Record<string, Readonly<Record<string, Readonly<Record<string, boolean>>>>>
>;

export const markdownPreviewOf = (
  previews: MarkdownPreviews,
  { hostId, planeId }: PlaneRef,
  key: string,
): boolean | undefined => previews[hostId]?.[planeId]?.[key];

export const setMarkdownPreview = (
  previews: MarkdownPreviews,
  { hostId, planeId }: PlaneRef,
  key: string,
  preview: boolean,
): MarkdownPreviews => {
  const planes = previews[hostId] ?? {};
  const plane = { ...planes[planeId], [key]: preview };
  return { ...previews, [hostId]: { ...planes, [planeId]: plane } };
};

// Only the choices of tabs still open in `tabs`; `previews` itself when none is dropped.
export const keepOpenPreviews = (previews: MarkdownPreviews, tabs: FileTabs): MarkdownPreviews => {
  let dropped = false;
  let kept: MarkdownPreviews = {};
  for (const [hostId, planes] of Object.entries(previews)) {
    for (const [planeId, plane] of Object.entries(planes)) {
      const open = new Set(planeFileTabs(tabs, { hostId, planeId }).tabs.map(fileTabKey));
      for (const [key, preview] of Object.entries(plane)) {
        if (open.has(key)) kept = setMarkdownPreview(kept, { hostId, planeId }, key, preview);
        else dropped = true;
      }
    }
  }
  return dropped ? kept : previews;
};

// What a file tab is called: its file's name, and which side of a change it shows.
export function fileTabTitle(tab: FileRef): string {
  const name = baseName(tab.path);
  switch (tab.mode) {
    case "index":
      return `${name} (Index)`;
    case "worktree":
      return `${name} (Working Tree)`;
    case "file":
      return name;
  }
}

// Key → the shortest trailing folder that tells apart file tabs whose file names collide;
// tabs with a unique name get none.
export function folderSuffixes(tabs: readonly FileTab[]): Map<string, string> {
  const pathsByName = new Map<string, Set<string>>();
  for (const tab of tabs) {
    const name = baseName(tab.path);
    pathsByName.set(name, (pathsByName.get(name) ?? new Set()).add(tab.path));
  }
  const suffixes = new Map<string, string>();
  for (const tab of tabs) {
    const paths = pathsByName.get(baseName(tab.path));
    if (!paths || paths.size < 2) continue;
    suffixes.set(fileTabKey(tab), distinctFolder(tab.path, [...paths]));
  }
  return suffixes;
}

// `""` for the plane root.
export function folderOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

// A Markdown link's `href` in the file at `fromPath` → the plane path it points to.
// `#fragment` and `?query` drop, the rest is percent-decoded, and `/x` is
// plane-root-relative like a repo-root link on GitHub. Null for a scheme or `//` link,
// a folder, the plane root, or anything above it.
export function resolvePlaneLink(fromPath: string, href: string): string | null {
  const bare = href.replace(/[?#].*$/, "");
  if (bare === "" || SCHEME.test(bare) || bare.startsWith("//")) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(bare);
  } catch {
    return null;
  }
  const segments = decoded.startsWith("/") ? [] : folderOf(fromPath).split("/").filter(Boolean);
  const parts = decoded.split("/");
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (segments.pop() === undefined) return null;
    } else segments.push(part);
  }
  const last = parts.at(-1);
  if (last === "" || last === "." || last === ".." || segments.length === 0) return null;
  return segments.join("/");
}

const NONE: PlaneFileTabs = { tabs: [], active: null };

// A URL scheme such as `https:` or `mailto:`.
const SCHEME = /^[a-z][a-z\d+.-]*:/i;

const put = (tabs: FileTabs, { hostId, planeId }: PlaneRef, value: PlaneFileTabs): FileTabs => {
  const { [planeId]: _, ...others } = tabs[hostId] ?? {};
  const planes = value.tabs.length === 0 ? others : { ...others, [planeId]: value };
  const { [hostId]: __, ...hosts } = tabs;
  return Object.keys(planes).length === 0 ? hosts : { ...hosts, [hostId]: planes };
};

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

function distinctFolder(path: string, colliding: string[]): string {
  const folder = folderOf(path);
  if (folder === "") return "./";
  const segments = folder.split("/");
  for (let n = 1; n < segments.length; n++) {
    const tail = trailing(folder, n);
    if (!colliding.some((other) => other !== path && trailing(folderOf(other), n) === tail)) {
      return tail;
    }
  }
  return folder;
}

const trailing = (folder: string, n: number) => folder.split("/").slice(-n).join("/");
