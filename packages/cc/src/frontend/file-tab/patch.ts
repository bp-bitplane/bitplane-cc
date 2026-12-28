/**
 * Reading a unified patch without the renderer, so the File tab can decide
 * what to show before `DiffView` (and `@pierre/diffs`) loads.
 */

/** Past this many added and removed lines, a diff waits for "Show anyway". */
export const MAX_CHANGED_LINES = 20_000;

export function changedLines(patch: string): number {
  let count = 0;
  let inHunk = false;
  for (const line of patch.split("\n")) {
    if (line.startsWith("@@")) inHunk = true;
    else if (line.startsWith("diff --git")) inHunk = false;
    else if (inHunk && (line.startsWith("+") || line.startsWith("-"))) count++;
  }
  return count;
}

export function renameOf(patch: string): { from: string; to: string } | null {
  const from = /^rename from (.+)$/m.exec(patch)?.[1];
  const to = /^rename to (.+)$/m.exec(patch)?.[1];
  return from && to ? { from, to } : null;
}
