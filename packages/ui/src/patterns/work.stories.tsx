import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "#components/button";
import { FileTabHeader, type FileView } from "./file-tab-header";
import { CHANGE_GROUPS, CREATE_LOG, CREATE_PHASES, POST_CREATE_LOG, PROJECTS } from "./fixtures";
import { CreateProgress, FailureEnvelope, LogView } from "./log-view";
import { ProjectPicker } from "./project-picker";
import { SourceControlSection } from "./source-control";

const meta: Meta = { title: "Patterns/Create, source control and file tabs" };
export default meta;

export const Creating: StoryObj = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <div className="flex h-screen">
      <CreateProgress
        title="Creating bitplane-cc-refactor…"
        phases={CREATE_PHASES}
        current={2}
        log={CREATE_LOG}
        startedBy="cc"
      />
    </div>
  ),
};

export const CreateFailed: StoryObj = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <div className="flex h-screen">
      <CreateProgress
        title="Couldn't create bitplane-cc-refactor"
        phases={CREATE_PHASES}
        current={1}
        log={CREATE_LOG}
        failure={
          <FailureEnvelope
            message="Fetching @bp/bitplane-cc failed"
            details={["git fetch exited with 128", "Permission denied (publickey)"]}
            remedy="Check your SSH key, then try again."
          />
        }
        actions={
          <>
            <Button variant="primary">Try again</Button>
            <Button>Dismiss</Button>
          </>
        }
      />
    </div>
  ),
};

export const Logs: StoryObj = {
  render: () => (
    <div className="flex w-150 flex-col gap-3">
      <LogView text={POST_CREATE_LOG} className="h-30 flex-none" />
      <FailureEnvelope
        boxed
        message="bitplane-cc-refactor already exists"
        remedy="Pick another name."
      />
    </div>
  ),
};

export const Picker: StoryObj = {
  render: () => (
    <PickerDemo initial={["@bp/bitplane-cc", "@sos/services/device-provisioning-authority"]} />
  ),
};

export const PickerSearching: StoryObj = {
  render: () => <PickerDemo initial={["@sos/services/core"]} initialQuery="dev" />,
};

export const PickerNoMatch: StoryObj = {
  render: () => <PickerDemo initial={[]} initialQuery="kiosk" />,
};

export const SourceControl: StoryObj = {
  render: () => (
    <div className="w-80 bg-panel">
      <SourceControlSection
        name="bitplane-cc"
        branch="alfonz/bitplane-cc-refactor"
        ahead={2}
        groups={CHANGE_GROUPS}
      />
      <SourceControlSection name="bitplane-sessiond" branch="main" behind={3} groups={[]} />
      <SourceControlSection
        name="bitplane-protocol"
        branch="detached at f106f6f"
        warning="Couldn't read git status: index.lock exists"
      />
      <SourceControlSection
        name="bitplane-docs"
        branch="main"
        defaultExpanded={false}
        groups={CHANGE_GROUPS}
      />
    </div>
  ),
};

export const FileTabHeaders: StoryObj = {
  render: function Render() {
    const [view, setView] = useState<FileView>("preview");
    return (
      <div className="flex w-150 flex-col gap-3">
        <FileTabHeader path="packages/ui/src/theme.css" />
        <FileTabHeader path="src/tabs/Tab.tsx" renamedFrom="src/tabs/SessionTab.tsx" />
        <FileTabHeader path="README.md" view={view} onViewChange={setView} />
      </div>
    );
  },
};

function PickerDemo({ initial, initialQuery = "" }: { initial: string[]; initialQuery?: string }) {
  const [picked, setPicked] = useState(initial);
  const [query, setQuery] = useState(initialQuery);
  return (
    <div className="w-120">
      <ProjectPicker
        projects={PROJECTS}
        picked={picked}
        query={query}
        onQueryChange={setQuery}
        onToggle={(spec) =>
          setPicked((current) =>
            current.includes(spec) ? current.filter((s) => s !== spec) : [...current, spec],
          )
        }
      />
    </div>
  );
}
