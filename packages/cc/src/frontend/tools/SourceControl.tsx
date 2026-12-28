import type { GitChange } from "@bitplane/protocol/schema";
import { type ChangeGroup, EmptyState, SourceControlSection } from "@bitplane/ui/patterns";
import type { FileRef, FileTabMode } from "../../backend/files/fileContents";
import type { Repo, SourceControlData } from "../../backend/state/PlaneTools";
import { headLabel, repoPrefix } from "./files/filesTree";

export function SourceControl({
  data,
  root,
  activeFileTab,
  collapsed,
  onToggle,
  onOpen,
}: {
  data: SourceControlData;
  root: string;
  activeFileTab: FileRef | undefined;
  // Repo paths whose sections are collapsed.
  collapsed: ReadonlySet<string>;
  onToggle: (repoPath: string) => void;
  onOpen: (tab: FileRef) => void;
}) {
  if (data.kind === "error") {
    return (
      <EmptyState tone="error" title="Couldn't read git status">
        {data.message}
      </EmptyState>
    );
  }
  if (data.kind === "loading") return <EmptyState tone="loading" title="Reading git status…" />;
  if (data.repos.length === 0) {
    return <EmptyState title="No repositories">This plane has no members.</EmptyState>;
  }
  return (
    <div>
      {data.repos.map((repo) => (
        <RepoSection
          key={repo.path}
          repo={repo}
          root={root}
          activeFileTab={activeFileTab}
          expanded={!collapsed.has(repo.path)}
          onToggle={() => onToggle(repo.path)}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

const MODES: Record<ChangeGroup["title"], FileTabMode> = {
  Staged: "index",
  Changes: "worktree",
  Untracked: "file",
  Conflicts: "worktree",
};

function RepoSection({
  repo,
  root,
  activeFileTab,
  expanded,
  onToggle,
  onOpen,
}: {
  repo: Repo;
  root: string;
  activeFileTab: FileRef | undefined;
  expanded: boolean;
  onToggle: () => void;
  onOpen: (tab: FileRef) => void;
}) {
  const prefix = repoPrefix(repo, root);
  const status = repo.state.kind === "ready" ? repo.state.status : null;
  const changes = (title: ChangeGroup["title"], list: readonly GitChange[], untracked = false) => ({
    title,
    changes: list.map((change) => {
      const path = (prefix ?? "") + change.path;
      return {
        path: change.path,
        kind: untracked ? ("untracked" as const) : kindOf(change.kind),
        from: change.from ?? undefined,
        // A repo outside the plane, or an untracked folder (`dir/`), has no file to open.
        openable: prefix !== null && !change.path.endsWith("/"),
        current: activeFileTab?.path === path && activeFileTab.mode === MODES[title],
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
                status.untracked.map((path) => ({ path, kind: "added" as const, from: null })),
                true,
              ),
            ]
          : []
      }
      expanded={expanded}
      onExpandedChange={onToggle}
      onOpenChange={(change, group) => {
        if (prefix !== null) onOpen({ path: prefix + change.path, mode: MODES[group] });
      }}
    />
  );
}

// A kind from a newer daemon shows as a modification.
const kindOf = (kind: GitChange["kind"]) => (kind === "unknown" ? "modified" : kind);
