import type { MenuAction, MenuEntry } from "@bitplane/ui";
import { EmptyState } from "@bitplane/ui/patterns";
import { useEffect, useMemo } from "react";
import type { FilesData, Repo } from "../../../backend/state/PlaneTools";
import { FileTree } from "./FileTree";
import { fileStatuses, initialExpanded, listingKey, repoBranches, treeData } from "./filesTree";

export function Files({
  data,
  repos,
  root,
  onExpandedChange,
  onOpen,
}: {
  data: FilesData;
  // The plane's repos once git status is read, for the tree's statuses and branches.
  repos: readonly Repo[] | null;
  root: string;
  onExpandedChange: (expanded: readonly string[]) => void;
  // Opens a file, by its path in the plane.
  onOpen: (path: string) => void;
}) {
  const { listings, error, errors, expanded } = data;

  // Opens on the members' folders, each one collapsed.
  useEffect(() => {
    if (expanded === undefined && repos) onExpandedChange(initialExpanded(repos, root));
  }, [expanded, repos, root, onExpandedChange]);

  const tree = useMemo(() => treeData(listings, errors), [listings, errors]);
  const statuses = useMemo(
    () => fileStatuses(repos ?? [], root, tree.ignored),
    [repos, root, tree.ignored],
  );
  const decorations = useMemo(
    () => new Map([...repoBranches(repos ?? [], root), ...tree.errors]),
    [repos, root, tree.errors],
  );

  if (error && !listings.has("")) {
    return (
      <EmptyState tone="error" title="Couldn't list files">
        {error}
      </EmptyState>
    );
  }
  if (!listings.has("")) return <EmptyState tone="loading" title="Listing files…" />;
  return (
    <FileTree
      paths={tree.paths}
      folders={tree.folders}
      statuses={statuses}
      decorations={decorations}
      expanded={expanded ?? NONE}
      onExpandedChange={onExpandedChange}
      onOpen={(path) => {
        if (!tree.errors.has(path)) onOpen(path);
      }}
      onOpenExternal={() => {}}
      menu={(path) => (tree.errors.has(path) ? [] : menuFor(root, path, onOpen))}
    />
  );
}

// Folders only get the copy actions. Opening in an editor needs the desktop app.
function menuFor(root: string, path: string, onOpen: (path: string) => void): MenuEntry[] {
  if (path.endsWith("/")) return copyActions(root, path);
  return [{ label: "Open", run: () => onOpen(path) }, "separator", ...copyActions(root, path)];
}

function copyActions(root: string, path: string): MenuAction[] {
  const relative = listingKey(path);
  const copy = (text: string) => () => void navigator.clipboard.writeText(text);
  return [
    { label: "Copy path", run: copy(`${root.replace(/\/$/, "")}/${relative}`) },
    { label: "Copy relative path", run: copy(relative) },
  ];
}

const NONE: readonly string[] = [];
