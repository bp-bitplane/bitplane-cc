import type { ReactNode } from "react";
import { Button } from "../../src";
import { EmptyState, FileTabHeader, SourceControlSection } from "../../src/patterns";
import { BITPLANE_CC_REPO } from "../../src/patterns/fixtures";
import { AppShell, type FileTab, NOT_ON_THIS_MACHINE, type ToolId } from "../shell";
import { FakeDiff } from "../stand-ins/FakeDiff";
import { FakeMarkdown } from "../stand-ins/FakeMarkdown";
import type { Screen } from "./screen";

const GROUP = "File tabs";

export const screens: Screen[] = [
  {
    id: "file-tabs/diff",
    group: GROUP,
    title: "Diff",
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
  },
  {
    id: "file-tabs/plain",
    group: GROUP,
    title: "Plain file",
    render: () => (
      <FileShell tab={{ id: "f-vite", label: "vite.config.ts" }}>
        <FileTabHeader path="vite.config.ts" />
        <PlainFile lines={VITE_CONFIG} />
      </FileShell>
    ),
  },
  {
    id: "file-tabs/remote",
    group: GROUP,
    title: "File on another machine",
    render: () => (
      <FileShell plane="train-embeddings" tab={{ id: "f-train", label: "train.py" }}>
        <FileTabHeader path="train.py" vscodeDisabled={NOT_ON_THIS_MACHINE} />
        <PlainFile lines={TRAIN_PY} />
      </FileShell>
    ),
  },
  {
    id: "file-tabs/markdown",
    group: GROUP,
    title: "Markdown preview",
    render: () => (
      <FileShell tab={{ id: "f-readme", label: "README.md" }}>
        <FileTabHeader path="packages/ui/README.md" view="preview" />
        <FakeMarkdown />
      </FileShell>
    ),
  },
  {
    id: "file-tabs/preview-tab",
    group: GROUP,
    title: "Preview tab",
    render: () => (
      <FileShell tab={{ id: "f-main", label: "main.tsx", preview: true }}>
        <FileTabHeader path="src/main.tsx" />
        <PlainFile lines={MAIN_TSX} />
      </FileShell>
    ),
  },
  {
    id: "file-tabs/couldnt-open",
    group: GROUP,
    title: "Couldn't open",
    render: () => (
      <FileShell tab={{ id: "f-gone", label: "notes.md" }}>
        <FileTabHeader path="docs/notes.md" />
        <EmptyState tone="error" title="Couldn't open notes.md">
          <p>No such file or directory (os error 2)</p>
        </EmptyState>
      </FileShell>
    ),
  },
  {
    id: "file-tabs/binary",
    group: GROUP,
    title: "Binary file",
    render: () => (
      <FileShell tab={{ id: "f-icon", label: "icon.png" }}>
        <FileTabHeader path="src-tauri/icons/icon.png" />
        <EmptyState title="Binary file" actions={<OpenInVsCode />}>
          <p>48.2 KB</p>
        </EmptyState>
      </FileShell>
    ),
  },
  {
    id: "file-tabs/too-large",
    group: GROUP,
    title: "Too large to show",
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
  },
  {
    id: "file-tabs/no-changes",
    group: GROUP,
    title: "No changes",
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
  },
];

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
