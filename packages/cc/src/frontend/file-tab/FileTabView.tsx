import { Button } from "@bitplane/ui";
import { EmptyState, FileTabHeader } from "@bitplane/ui/patterns";
import { lazy, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { FileContents, FileDiff, FileRef, FileText } from "../../backend/files/fileContents";
import { type FileTab, fileTabTitle } from "../state/fileTabs";
import type { DiffStyle } from "../state/UiState";
import { changedLines, MAX_CHANGED_LINES, renameOf } from "./patch";

const DiffView = lazy(() => import("./DiffView"));
const MarkdownView = lazy(() => import("./MarkdownView"));

// How a file tab reads its plane's files; each call rejects with an Error whose message
// says why the file couldn't be read.
export interface FileReader {
  // `force` reads past the size limit ("Show anyway").
  readonly diff: (file: FileRef, force: boolean) => Promise<FileDiff>;
  readonly text: (path: string) => Promise<FileText>;
  readonly contents: (file: FileRef) => Promise<FileContents>;
  readonly isFolder: (path: string) => Promise<boolean>;
}

export interface FileTabViewProps {
  readonly tab: FileTab;
  readonly plane: { readonly name: string; readonly kind: "ready" | "gone" | "creating" };
  /** Undefined until the tab can read, such as while its plane's git status loads. */
  readonly reader: FileReader | undefined;
  /** Bumped when the file or its repo changed; the last content stays up meanwhile. */
  readonly version: number;
  readonly diffStyle: DiffStyle;
  readonly onDiffStyleChange: (style: DiffStyle) => void;
  /** Whether a Markdown file shows rendered; undefined shows a plain file rendered. */
  readonly preview: boolean | undefined;
  readonly onPreviewChange: (preview: boolean) => void;
  /** Opens another file of the plane, as a Markdown link does. */
  readonly onOpenFile: (path: string) => void;
  /** A link that leaves cc. */
  readonly onOpenUrl?: (url: string) => void;
}

type Sides =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; contents: FileContents };

type Content =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "diff"; diff: Exclude<FileDiff, { kind: "plain" }> }
  | { kind: "plain"; text: FileText };

// A file tab: its diff or plain contents, a header, and every state in between.
export function FileTabView({
  tab,
  plane,
  reader,
  version,
  diffStyle,
  onDiffStyleChange,
  preview: previewSet,
  onPreviewChange,
  onOpenFile,
  onOpenUrl,
}: FileTabViewProps) {
  const { path, mode } = tab;
  const [content, setContent] = useState<Content>({ kind: "loading" });
  const [force, setForce] = useState(false);
  const [showAnyway, setShowAnyway] = useState(false);
  const [sides, setSides] = useState<Sides>({ kind: "loading" });
  // The latest reader, so a new one for the same plane doesn't read again by itself.
  const latest = useRef(reader);
  latest.current = reader;
  const ready = reader !== undefined && plane.kind === "ready";

  useEffect(() => {
    const read = latest.current;
    if (!ready || !read) return;
    void version;
    let current = true;
    void readContent(read, { path, mode }, force).then((loaded) => {
      if (current) setContent(loaded);
    });
    return () => {
      current = false;
    };
  }, [ready, path, mode, force, version]);

  const loadContents = useCallback(() => {
    const read = latest.current;
    return read ? read.contents({ path, mode }) : Promise.reject(new Error("not connected"));
  }, [path, mode]);

  const openLink = useCallback(
    (target: string) => {
      const read = latest.current;
      // A missing file still opens, to its error state; a folder doesn't.
      void (read ? read.isFolder(target) : Promise.resolve(false))
        .catch(() => false)
        .then((folder) => folder || onOpenFile(target));
    },
    [onOpenFile],
  );

  const patch = content.kind === "diff" && content.diff.kind === "diff" ? content.diff.patch : null;
  const markdown =
    isMarkdown(path) && content.kind === "plain" && content.text.kind === "text"
      ? content.text.contents
      : null;
  // A rendered document has no single-column diff form, so a diff previews only in Split.
  const previewable =
    markdown !== null || (isMarkdown(path) && patch !== null && diffStyle === "split");
  const preview = previewable && (previewSet ?? markdown !== null);
  const previewDiff = preview && patch !== null;

  useEffect(() => {
    if (!previewDiff) return;
    void version;
    let current = true;
    loadContents().then(
      (contents) => current && setSides({ kind: "ready", contents }),
      (error) => current && setSides({ kind: "error", message: messageOf(error) }),
    );
    return () => {
      current = false;
    };
  }, [previewDiff, loadContents, version]);

  if (plane.kind !== "ready") return <PlaneNotice plane={plane} />;

  const rename = patch ? renameOf(patch) : null;

  return (
    <div className="absolute inset-0 flex flex-col bg-background">
      <FileTabHeader
        path={rename ? rename.to : path}
        renamedFrom={rename?.from}
        view={previewable ? (preview ? "preview" : "source") : undefined}
        onViewChange={(view) => onPreviewChange(view === "preview")}
        diffLayout={patch ? diffStyle : undefined}
        onDiffLayoutChange={onDiffStyleChange}
        vscode={false}
      />
      <div className="relative flex min-h-0 flex-1">
        {preview ? (
          <Suspense fallback={null}>
            {markdown !== null ? (
              <MarkdownView
                path={path}
                source={markdown}
                onOpenLink={openLink}
                onOpenUrl={onOpenUrl}
              />
            ) : (
              <PreviewSides tab={tab} sides={sides} onOpenLink={openLink} onOpenUrl={onOpenUrl} />
            )}
          </Suspense>
        ) : (
          <TabContent
            tab={tab}
            content={content}
            showAnyway={showAnyway}
            onForce={() => setForce(true)}
            onShowAnyway={() => setShowAnyway(true)}
            diffStyle={diffStyle}
            loadContents={loadContents}
          />
        )}
      </div>
    </div>
  );
}

// Both sides of a Markdown diff, rendered; Source is where the changes show.
function PreviewSides({
  tab,
  sides,
  onOpenLink,
  onOpenUrl,
}: {
  tab: FileTab;
  sides: Sides;
  onOpenLink: (path: string) => void;
  onOpenUrl?: (url: string) => void;
}) {
  switch (sides.kind) {
    case "loading":
      return null;
    case "error":
      return (
        <EmptyState tone="error" title={`Couldn't open ${fileTabTitle(tab)}`}>
          {sides.message}
        </EmptyState>
      );
    case "ready":
      return (
        <div className="grid min-h-0 min-w-0 flex-1 grid-cols-2 grid-rows-[minmax(0,1fr)] [&>*+*]:border-l">
          <MarkdownView
            path={tab.path}
            source={sides.contents.old}
            note="Before"
            onOpenLink={onOpenLink}
            onOpenUrl={onOpenUrl}
          />
          <MarkdownView
            path={tab.path}
            source={sides.contents.new}
            note={tab.mode === "index" ? "Staged" : "Working tree"}
            onOpenLink={onOpenLink}
            onOpenUrl={onOpenUrl}
          />
        </div>
      );
  }
}

// What the tab shows of its file when it isn't previewed.
function TabContent({
  tab,
  content,
  showAnyway,
  onForce,
  onShowAnyway,
  diffStyle,
  loadContents,
}: {
  tab: FileTab;
  content: Content;
  showAnyway: boolean;
  // Past the daemon read's size limit: read the diff again without it.
  onForce: () => void;
  // Past the changed-line limit: render the diff already read.
  onShowAnyway: () => void;
  diffStyle: DiffStyle;
  loadContents: () => Promise<FileContents>;
}) {
  const title = fileTabTitle(tab);
  switch (content.kind) {
    case "loading":
      return null;
    case "error":
      return (
        <EmptyState tone="error" title={`Couldn't open ${title}`}>
          {content.message}
        </EmptyState>
      );
    case "plain":
      switch (content.text.kind) {
        case "text":
          return (
            <Suspense fallback={null}>
              <DiffView kind="file" name={tab.path} contents={content.text.contents} />
            </Suspense>
          );
        case "binary":
          return <EmptyState title="Binary file">{formatSize(content.text.size)}</EmptyState>;
        case "tooLarge":
          return <EmptyState title="Too large to show">{formatSize(content.text.size)}</EmptyState>;
      }
      return null;
    case "diff": {
      const { diff } = content;
      switch (diff.kind) {
        case "none":
          return (
            <EmptyState title="No changes">
              {tab.path} has no {tab.mode === "index" ? "staged" : "unstaged"} changes anymore.
            </EmptyState>
          );
        case "binary":
          return (
            <EmptyState title="Binary file">
              {formatSize(diff.oldSize)} → {formatSize(diff.newSize)}
            </EmptyState>
          );
        case "tooLarge":
          return <TooLarge onShowAnyway={onForce}>{formatSize(diff.size)}</TooLarge>;
        case "diff": {
          const lines = changedLines(diff.patch);
          if (lines > MAX_CHANGED_LINES && !showAnyway) {
            return (
              <TooLarge onShowAnyway={onShowAnyway}>
                {lines.toLocaleString("en-US")} changed lines
              </TooLarge>
            );
          }
          return (
            <Suspense fallback={null}>
              <DiffView
                kind="patch"
                patch={diff.patch}
                diffStyle={diffStyle}
                loadContents={loadContents}
              />
            </Suspense>
          );
        }
      }
    }
  }
}

function TooLarge({ children, onShowAnyway }: { children: ReactNode; onShowAnyway: () => void }) {
  return (
    <EmptyState
      title="Too large to show"
      actions={<Button onClick={onShowAnyway}>Show anyway</Button>}
    >
      {children}
    </EmptyState>
  );
}

// The tool panel's notices, for a plane the file tab can't read.
function PlaneNotice({ plane }: { plane: FileTabViewProps["plane"] }) {
  return plane.kind === "creating" ? (
    <EmptyState title={`${plane.name} is being created`}>
      Files are available once it's ready.
    </EmptyState>
  ) : (
    <EmptyState title={`${plane.name} is gone`}>Its plane root no longer exists.</EmptyState>
  );
}

// A file tab with no diff shows the file itself.
async function readContent(reader: FileReader, file: FileRef, force: boolean): Promise<Content> {
  try {
    const diff = await reader.diff(file, force);
    if (diff.kind !== "plain") return { kind: "diff", diff };
    return { kind: "plain", text: await reader.text(file.path) };
  } catch (error) {
    return { kind: "error", message: messageOf(error) };
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

// `.md` or `.markdown`, any case.
const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path);

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
