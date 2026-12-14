import { IconButton } from "@bitplane/ui";
import { type ChangeGroup, EmptyState, SourceControlSection } from "@bitplane/ui/patterns";
import { ChevronsDownUp, ChevronsUpDown, RefreshCw } from "lucide-react";
import { useEffect } from "react";
import type { Change, Repo } from "../ipc";
import { labelFor } from "../keymap";
import { activeFileTab, findPlane } from "../store/selectors";
import {
  loadSourceControl,
  openFileTab,
  setAllReposCollapsed,
  toggleRepoCollapsed,
  useStore,
  watchSourceControl,
} from "../store/store";
import type { FileTab, FileTabMode } from "../tabs/fileTabs";
import { headLabel, repoPrefix } from "./files/filesTree";

export function SourceControl({ planeId }: { planeId: string }) {
  const sourceControl = useStore((s) => s.sourceControl);
  useEffect(() => {
    void loadSourceControl(planeId);
    return watchSourceControl(planeId);
  }, [planeId]);
  const current = sourceControl?.planeId === planeId ? sourceControl : null;
  if (current?.error) {
    return (
      <EmptyState tone="error" title="Couldn't read git status">
        {current.error}
      </EmptyState>
    );
  }
  if (!current?.repos) return <EmptyState tone="loading" title="Reading git status…" />;
  if (current.repos.length === 0) {
    return (
      <EmptyState title="No repositories">
        This plane has no Members and no git repos at its root or in projects/.
      </EmptyState>
    );
  }
  return (
    <div>
      {current.repos.map((repo) => (
        <RepoSection key={repo.path} planeId={planeId} repo={repo} />
      ))}
    </div>
  );
}

export function SourceControlActions({ planeId }: { planeId: string }) {
  const platform = useStore((s) => s.platform);
  return (
    <>
      <IconButton label="Expand all" onClick={() => setAllReposCollapsed(false)}>
        <ChevronsUpDown size={14} strokeWidth={1.75} />
      </IconButton>
      <IconButton label="Collapse all" onClick={() => setAllReposCollapsed(true)}>
        <ChevronsDownUp size={14} strokeWidth={1.75} />
      </IconButton>
      <IconButton
        label={`Refresh (${labelFor(platform, "refresh")})`}
        onClick={() => void loadSourceControl(planeId)}
      >
        <RefreshCw size={14} strokeWidth={1.75} />
      </IconButton>
    </>
  );
}

const MODES: Record<ChangeGroup["title"], FileTabMode> = {
  Staged: "index",
  Changes: "worktree",
  Untracked: "file",
  Conflicts: "worktree",
};

function RepoSection({ planeId, repo }: { planeId: string; repo: Repo }) {
  const expanded = useStore((s) => !s.repoCollapsed[repo.path]);
  const prefix = useStore((s) => repoPrefix(repo, findPlane(s, planeId)?.directory ?? ""));
  const active = useStore((s) => activeFileTab(s, planeId));
  const status = repo.state.kind === "ready" ? repo.state.status : null;
  const changes = (title: ChangeGroup["title"], list: Change[], untracked = false) => ({
    title,
    changes: list.map((change) => {
      const path = (prefix ?? "") + change.path;
      return {
        path: change.path,
        kind: untracked ? ("untracked" as const) : change.kind,
        from: change.from ?? undefined,
        // A repo outside the plane, or an untracked folder (`dir/`), has no file to open.
        openable: prefix !== null && !change.path.endsWith("/"),
        current: isCurrent(active, path, MODES[title]),
      };
    }),
  });
  const empty =
    status && status.staged.length + status.unstaged.length + status.untracked.length === 0;
  return (
    <SourceControlSection
      name={repo.name}
      title={repo.path}
      branch={status ? headLabel(status.head) : undefined}
      ahead={status?.tracking?.ahead}
      behind={status?.tracking?.behind}
      warning={
        repo.state.kind === "missing"
          ? `Worktree missing: ${repo.path}`
          : repo.state.kind === "failed"
            ? repo.state.message
            : undefined
      }
      message={empty ? "No changes" : undefined}
      groups={
        status
          ? [
              changes("Staged", status.staged),
              changes("Changes", status.unstaged),
              changes(
                "Untracked",
                status.untracked.map((path) => ({ path, kind: "added", from: null })),
                true,
              ),
            ]
          : []
      }
      expanded={expanded}
      onExpandedChange={() => toggleRepoCollapsed(repo.path)}
      onOpenChange={(change, group) => {
        if (prefix !== null) openFileTab(planeId, prefix + change.path, MODES[group]);
      }}
    />
  );
}

function isCurrent(active: FileTab | undefined, path: string, mode: FileTabMode): boolean {
  return active?.path === path && active.mode === mode;
}
