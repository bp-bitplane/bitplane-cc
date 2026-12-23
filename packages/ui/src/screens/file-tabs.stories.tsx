import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { Button } from "../index";
import { DocumentPane, EmptyState, FileTabHeader, SourceControlSection } from "../patterns";
import { BITPLANE_CC_REPO } from "../patterns/fixtures";
import { AppShell, type FileTab, NOT_ON_THIS_MACHINE, type ToolId, WindowFrame } from "./shell";
import { AdrDocument, PlanDocument, ReadmeDocument } from "./stand-ins/documents";
import { FakeDiff } from "./stand-ins/FakeDiff";

const meta: Meta = {
  title: "Screens/File tabs",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <WindowFrame>{Story()}</WindowFrame>],
};
export default meta;

export const Diff: StoryObj = {
  name: "Diff",
  render: () => (
    <FileShell
      tab={{ id: "f-theme", label: "theme.css" }}
      tool="source-control"
      toolPanel={<SourceControlSection {...BITPLANE_CC_REPO} />}
    >
      <FileTabHeader path="src/theme.css" diffLayout="unified" />
      <FakeDiff />
    </FileShell>
  ),
};

export const Plain: StoryObj = {
  name: "Plain file",
  render: () => (
    <FileShell tab={{ id: "f-vite", label: "vite.config.ts" }}>
      <FileTabHeader path="vite.config.ts" />
      <PlainFile lines={VITE_CONFIG} />
    </FileShell>
  ),
};

export const Remote: StoryObj = {
  name: "File on another machine",
  render: () => (
    <FileShell plane="train-embeddings" tab={{ id: "f-train", label: "train.py" }}>
      <FileTabHeader path="train.py" vscodeDisabled={NOT_ON_THIS_MACHINE} />
      <PlainFile lines={TRAIN_PY} />
    </FileShell>
  ),
};

export const Markdown: StoryObj = {
  name: "Markdown preview",
  render: () => (
    <FileShell tab={{ id: "f-readme", label: "README.md" }}>
      <FileTabHeader path="packages/ui/README.md" view="preview" />
      <DocumentPane>
        <ReadmeDocument />
      </DocumentPane>
    </FileShell>
  ),
};

export const MarkdownFrontMatter: StoryObj = {
  name: "Markdown preview, front matter",
  render: () => (
    <FileShell tab={{ id: "f-plan", label: "jittered-reconnect.md" }}>
      <FileTabHeader path="docs/plans/jittered-reconnect.md" view="preview" />
      <DocumentPane>
        <PlanDocument />
      </DocumentPane>
    </FileShell>
  ),
};

export const MarkdownDiff: StoryObj = {
  name: "Markdown preview, both sides of a diff",
  render: () => (
    <FileShell tab={{ id: "f-adr", label: "0009-pierre-diffs.md" }}>
      <FileTabHeader path="docs/adr/0009-pierre-diffs.md" view="preview" diffLayout="split" />
      <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-[minmax(0,1fr)] [&>*+*]:border-l">
        <DocumentPane note="Before">
          <AdrDocument />
        </DocumentPane>
        <DocumentPane note="Working tree">
          <AdrDocument changed />
        </DocumentPane>
      </div>
    </FileShell>
  ),
};

export const PreviewTab: StoryObj = {
  name: "Preview tab",
  render: () => (
    <FileShell tab={{ id: "f-main", label: "main.tsx", preview: true }}>
      <FileTabHeader path="src/main.tsx" />
      <PlainFile lines={MAIN_TSX} />
    </FileShell>
  ),
};

export const CouldntOpen: StoryObj = {
  name: "Couldn't open",
  render: () => (
    <FileShell tab={{ id: "f-gone", label: "notes.md" }}>
      <FileTabHeader path="docs/notes.md" />
      <EmptyState tone="error" title="Couldn't open notes.md">
        <p>No such file or directory (os error 2)</p>
      </EmptyState>
    </FileShell>
  ),
};

export const Binary: StoryObj = {
  name: "Binary file",
  render: () => (
    <FileShell tab={{ id: "f-icon", label: "icon.png" }}>
      <FileTabHeader path="src-tauri/icons/icon.png" />
      <EmptyState title="Binary file" actions={<OpenInVsCode />}>
        <p>48.2 KB</p>
      </EmptyState>
    </FileShell>
  ),
};

export const TooLarge: StoryObj = {
  name: "Too large to show",
  render: () => (
    <FileShell tab={{ id: "f-lock", label: "pnpm-lock.yaml" }}>
      <FileTabHeader path="pnpm-lock.yaml" />
      <EmptyState
        title="Too large to show"
        actions={
          <>
            <OpenInVsCode />
            <Button>Show anyway</Button>
          </>
        }
      >
        <p>2.4 MB</p>
      </EmptyState>
    </FileShell>
  ),
};

export const NoChanges: StoryObj = {
  name: "No changes",
  render: () => (
    <FileShell
      tab={{ id: "f-sidebar", label: "Sidebar.tsx" }}
      tool="source-control"
      toolPanel={<SourceControlSection {...BITPLANE_CC_REPO} groups={[]} />}
    >
      <FileTabHeader path="src/sidebar/Sidebar.tsx" />
      <EmptyState title="No changes">
        <p>src/sidebar/Sidebar.tsx has no unstaged changes anymore.</p>
      </EmptyState>
    </FileShell>
  ),
};

function FileShell({
  plane,
  tab,
  tool,
  toolPanel,
  children,
}: {
  plane?: string;
  tab: FileTab;
  tool?: ToolId;
  toolPanel?: ReactNode;
  children: ReactNode;
}) {
  return (
    <AppShell
      plane={plane}
      fileTabs={[tab]}
      activeTab={tab.id}
      tool={tool ?? null}
      toolPanel={toolPanel}
    >
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </AppShell>
  );
}

function OpenInVsCode() {
  return <Button>Open in VS Code</Button>;
}

function PlainFile({ lines }: { lines: string[] }) {
  return (
    <div className="min-h-0 flex-1 overflow-hidden py-1 font-mono text-sm leading-5 select-text">
      {lines.map((line, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static file contents
        <div key={i} className="flex whitespace-pre">
          <span className="w-12 shrink-0 pr-3 text-right text-faint-foreground">{i + 1}</span>
          <span>{line}</span>
        </div>
      ))}
    </div>
  );
}

const TRAIN_PY = [
  "import torch",
  "from data import load_corpus",
  "",
  "def main() -> None:",
  '    corpus = load_corpus("s3://datasets/embeddings")',
  "    model = torch.compile(Encoder(dim=768))",
  "    train(model, corpus, epochs=4)",
];

const VITE_CONFIG = [
  'import react from "@vitejs/plugin-react";',
  'import { defineConfig } from "vite";',
  "",
  "const host = process.env.TAURI_DEV_HOST;",
  "",
  "export default defineConfig({",
  "  plugins: [react()],",
  "  clearScreen: false,",
  "  server: {",
  "    port: 1420,",
  "    strictPort: true,",
  "    host: host || false,",
  "  },",
  '  build: { target: "safari18", sourcemap: true },',
  "});",
];

const MAIN_TSX = [
  'import { StrictMode } from "react";',
  'import { createRoot } from "react-dom/client";',
  'import { App } from "./App";',
  'import "./theme.css";',
  "",
  'createRoot(document.getElementById("root")!).render(',
  "  <StrictMode>",
  "    <App />",
  "  </StrictMode>,",
  ");",
];
