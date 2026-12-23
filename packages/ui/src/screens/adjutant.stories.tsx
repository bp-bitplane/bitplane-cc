import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import {
  AdjutantIcon,
  AdjutantPane,
  type AgentState,
  AgentTurn,
  ChangedFiles,
  Choice,
  Composer,
  ComposerSelect,
  DiffCounts,
  EmptyState,
  Prose,
  SessionSlot,
  type Skill,
  SkillText,
  StepOutput,
  type StepState,
  Steps,
  Thinking,
  ToolStep,
  TurnError,
  UserMessage,
} from "../patterns";
import { PLANE_TABS, PLANES } from "../patterns/fixtures";
import { AppShell, WindowFrame } from "./shell";
import { FakeCode } from "./stand-ins/FakeCode";
import { type DiffLine, FakeDiff } from "./stand-ins/FakeDiff";

const meta: Meta = {
  title: "Screens/Adjutant tab",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <WindowFrame>{Story()}</WindowFrame>],
};
export default meta;

export const Empty: StoryObj = {
  name: "New conversation",
  render: () => (
    <AdjutantShell label="New conversation" state="idle">
      <AdjutantPane input={<DemoComposer />}>
        <EmptyState title="What should Claude do in this plane?">
          <p>It starts in the plane root.</p>
        </EmptyState>
      </AdjutantPane>
    </AdjutantShell>
  ),
};

export const PickingSkill: StoryObj = {
  name: "Picking a skill",
  render: () => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer initial="/re" />}>
        <Explained />
      </AdjutantPane>
    </AdjutantShell>
  ),
};

export const SkillsInDraft: StoryObj = {
  name: "Skills in the message",
  render: () => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer initial={DRAFT} />}>
        <Explained />
      </AdjutantPane>
    </AdjutantShell>
  ),
};

export const Working: StoryObj = {
  name: "Claude working",
  render: () => (
    <AdjutantShell state="busy">
      <AdjutantPane input={<DemoComposer busy />}>
        <Explained />
        <Prompt />
        <AgentTurn running>
          <Investigation />
          <Steps>
            <EditSource />
            <EditTest />
            <RunTests state="running" />
          </Steps>
        </AgentTurn>
      </AdjutantPane>
    </AdjutantShell>
  ),
};

export const Done: StoryObj = {
  name: "Turn finished",
  render: () => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer />}>
        <Explained />
        <Prompt />
        <AgentTurn footer="Opus · 48s · $0.17">
          <Investigation />
          <Steps>
            <EditSource />
            <EditTest />
            <RunTests />
          </Steps>
          <Prose>
            <p>
              The test was flaky because <code>reconnect</code> had no way to stop, so a loop left
              over from one test ate the next test's timers.
            </p>
            <ul>
              <li>
                <code>reconnect</code> now takes an <code>AbortSignal</code> and ends when it aborts
              </li>
              <li>
                <code>backoff</code> spreads retries over the upper half of the window
              </li>
              <li>the test aborts its loop when it's done</li>
            </ul>
            <p>150 of 150 runs passed.</p>
          </Prose>
          <ChangedFiles
            files={[
              { path: SOURCE, added: 7, removed: 5 },
              { path: TEST, added: 4, removed: 2 },
            ]}
          />
        </AgentTurn>
      </AdjutantPane>
    </AdjutantShell>
  ),
};

export const AsksEdit: StoryObj = {
  name: "Asks to edit",
  render: () => (
    <AdjutantShell state="waiting">
      <AdjutantPane
        input={
          <Choice
            title={`Edit ${SOURCE}?`}
            cancelLabel="deny"
            options={[
              { label: "Allow this edit" },
              { label: "Allow all edits in this session" },
              { label: "Deny, and tell Claude what to do instead", input: true },
            ]}
          />
        }
      >
        <Explained />
        <Prompt />
        <AgentTurn>
          <Investigation />
          <Steps>
            <EditSource state="waiting" />
          </Steps>
        </AgentTurn>
      </AdjutantPane>
    </AdjutantShell>
  ),
};

export const AsksCommand: StoryObj = {
  name: "Asks to run a command",
  render: () => (
    <AdjutantShell state="waiting">
      <AdjutantPane
        input={
          <Choice
            title="Run this command?"
            cancelLabel="deny"
            options={[
              { label: "Allow this command" },
              { label: "Always allow pnpm vitest in this session" },
              { label: "Deny, and tell Claude what to do instead", input: true },
            ]}
          />
        }
      >
        <Explained />
        <Prompt />
        <AgentTurn>
          <Investigation />
          <Steps>
            <EditSource />
            <EditTest />
            <RunTests state="waiting" />
          </Steps>
        </AgentTurn>
      </AdjutantPane>
    </AdjutantShell>
  ),
};

export const AsksQuestion: StoryObj = {
  name: "Asks a question",
  render: () => (
    <AdjutantShell state="waiting">
      <AdjutantPane
        input={
          <Choice
            title="What should reconnect do when its host is removed while it's retrying?"
            cancelLabel="skip"
            options={[
              {
                label: "Stop quietly",
                description: "The loop ends and the plane just disappears",
              },
              {
                label: "Stop and show a banner",
                description: "The user learns why their sessions are gone",
              },
              { label: "Keep retrying", description: "In case the host comes back" },
              { label: "Something else…", input: true },
            ]}
          />
        }
      >
        <Explained />
        <Prompt />
        <AgentTurn>
          <Investigation />
        </AgentTurn>
      </AdjutantPane>
    </AdjutantShell>
  ),
};

export const Failed: StoryObj = {
  name: "Turn failed",
  render: () => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer />}>
        <Explained />
        <Prompt />
        <AgentTurn>
          <Investigation />
          <Steps>
            <EditSource />
            <RunTests state="failed" />
          </Steps>
          <TurnError>API Error: 529 Overloaded. Claude Code gave up after 10 retries.</TurnError>
        </AgentTurn>
      </AdjutantPane>
    </AdjutantShell>
  ),
};

function AdjutantShell({
  label = "Fix flaky reconnect test",
  state,
  children,
}: {
  label?: string;
  state: AgentState;
  children: ReactNode;
}) {
  const tab = {
    id: "adjutant",
    label,
    kind: "claude",
    slot: <SessionSlot kind="claude" icon={<AdjutantIcon />} agentState={state} />,
  };
  const planes = PLANES.map((plane) =>
    plane.id === PLANE ? { ...plane, tabs: [...PLANE_TABS.slice(0, 2), tab] } : plane,
  );
  return (
    <AppShell planes={planes} plane={PLANE} activeTab={tab.id}>
      {children}
    </AppShell>
  );
}

function DemoComposer({ busy, initial = "" }: { busy?: boolean; initial?: string }) {
  const [draft, setDraft] = useState(initial);
  const [model, setModel] = useState("Opus");
  const [mode, setMode] = useState("Ask");
  return (
    <Composer
      value={draft}
      onValueChange={setDraft}
      skills={SKILLS}
      busy={busy}
      controls={
        <>
          <ComposerSelect
            label="Model"
            value={model}
            options={["Opus", "Sonnet", "Haiku"]}
            onChange={setModel}
          />
          <ComposerSelect
            label="Permission mode"
            value={mode}
            options={["Ask", "Accept edits", "Plan", "Bypass"]}
            onChange={setMode}
          />
        </>
      }
    />
  );
}

function Prompt() {
  return (
    <UserMessage>
      <SkillText text={PROMPT} skills={SKILLS} />
    </UserMessage>
  );
}

/** An earlier turn that is all prose, with a table and a code block. */
function Explained() {
  return (
    <>
      <UserMessage>How are tabs restored after a daemon restart?</UserMessage>
      <AgentTurn footer="Opus · 6s · $0.05">
        <Prose>
          <p>
            It depends on <strong>what</strong> restarted.
          </p>
          <table>
            <thead>
              <tr>
                <th>What restarted</th>
                <th>Sessions</th>
                <th>File tabs</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>cc only</td>
                <td>reattached, scrollback included</td>
                <td>lost</td>
              </tr>
              <tr>
                <td>the session daemon</td>
                <td>restored with a fresh shell</td>
                <td>kept</td>
              </tr>
            </tbody>
          </table>
          <p>After a daemon restart, cc maps the saved keys to the new sessions:</p>
          <FakeCode lang="ts">
            {"const idByKey = new Map(Object.values(sessions).map((s) => [s.key, s.id]));"}
          </FakeCode>
        </Prose>
      </AgentTurn>
    </>
  );
}

function Investigation() {
  return (
    <>
      <Steps>
        <Thinking>
          The test probably races the backoff timer. Look at how reconnect schedules its retries,
          and whether anything stops the loop once the test ends.
        </Thinking>
      </Steps>
      <Prose>
        <p>I'll look at the reconnect loop and its test first.</p>
      </Prose>
      <Steps>
        <ToolStep tool="Grep" detail="reconnect\(">
          <StepOutput>{GREP}</StepOutput>
        </ToolStep>
        <ToolStep tool="Read" detail={SOURCE}>
          <StepOutput>{before(SOURCE_DIFF)}</StepOutput>
        </ToolStep>
        <ToolStep tool="Read" detail={TEST}>
          <StepOutput>{before(TEST_DIFF)}</StepOutput>
        </ToolStep>
      </Steps>
      <Prose>
        <p>
          Found it. <code>reconnect</code> never stops, so the loop from one test keeps running into
          the next one and consumes its fake timers. I'll make it abortable and add jitter.
        </p>
      </Prose>
    </>
  );
}

function EditSource({ state }: { state?: StepState }) {
  return (
    <ToolStep
      tool="Edit"
      detail={SOURCE}
      state={state}
      counts={<DiffCounts added={7} removed={5} />}
    >
      <FakeDiff lines={SOURCE_DIFF} />
    </ToolStep>
  );
}

function EditTest() {
  return (
    <ToolStep tool="Edit" detail={TEST} counts={<DiffCounts added={4} removed={2} />}>
      <FakeDiff lines={TEST_DIFF} />
    </ToolStep>
  );
}

function RunTests({ state = "done" }: { state?: StepState }) {
  return (
    <ToolStep tool="Bash" detail={COMMAND} state={state}>
      <StepOutput>{TEST_OUTPUT[state]}</StepOutput>
    </ToolStep>
  );
}

/** The file as it was: a diff's lines without the added ones. */
function before(diff: DiffLine[]): string {
  return diff.flatMap(([kind, , , text]) => (kind === "+" ? [] : [text])).join("\n");
}

const PLANE = "bitplane-cc-refactor";
const PROMPT = "/diagnosing-bugs The reconnect test is flaky. Find out why and fix it.";
const DRAFT = `/tdd Cover the case where a host is removed while it's retrying, in src/hosts/reconnect.test.ts.

When the tests pass, run /code-review on the branch. There is no /deploy skill, so that one stays plain.`;

const SKILLS: Skill[] = [
  { name: "code-review", description: "Review the changes since a commit, branch or merge-base" },
  { name: "diagnosing-bugs", description: "Diagnosis loop for hard bugs and regressions" },
  { name: "prototype", description: "Build a throwaway prototype to answer a design question" },
  { name: "research", description: "Investigate a question against primary sources" },
  { name: "roll-reviewer", description: "Suggest who should review the current branch" },
  { name: "tdd", description: "Test-driven development, red-green-refactor" },
];

const SOURCE = "src/hosts/reconnect.ts";
const TEST = "src/hosts/reconnect.test.ts";
const COMMAND = "pnpm vitest run src/hosts/reconnect.test.ts --repeat 50";

const TEST_OUTPUT: Record<StepState, string> = {
  running: "Running…",
  waiting: `$ ${COMMAND}`,
  done: ` ✓ ${TEST} (3 tests) 214ms

 Test Files  1 passed (1)
      Tests  150 passed (150)
   Duration  1.92s`,
  failed: "ELIFECYCLE  Command failed with exit code 2.",
};

const GREP = `src/hosts/reconnect.ts:5:export async function reconnect(host: HostKey) {
src/hosts/reconnect.test.ts:3:  void reconnect(LOCAL);
src/store/hosts.ts:122:    void reconnect(host.key);`;

const SOURCE_DIFF: DiffLine[] = [
  ["-", "1", "", "export function backoff(attempt: number): number {"],
  ["-", "2", "", "  return Math.min(30_000, 500 * 2 ** attempt);"],
  ["+", "", "1", "export function backoff(attempt: number, random = Math.random): number {"],
  ["+", "", "2", "  const ceiling = Math.min(30_000, 500 * 2 ** attempt);"],
  ["+", "", "3", "  return ceiling / 2 + random() * (ceiling / 2);"],
  [" ", "3", "4", "}"],
  [" ", "4", "5", ""],
  ["-", "5", "", "export async function reconnect(host: HostKey) {"],
  ["-", "6", "", "  for (let attempt = 0; ; attempt++) {"],
  ["-", "7", "", "    if (await tryConnect(host)) return;"],
  ["-", "8", "", "    await sleep(backoff(attempt));"],
  ["+", "", "6", "export async function reconnect(host: HostKey, signal: AbortSignal) {"],
  ["+", "", "7", "  for (let attempt = 0; !signal.aborted; attempt++) {"],
  ["+", "", "8", "    if (await tryConnect(host, signal)) return;"],
  ["+", "", "9", "    await sleep(backoff(attempt), signal);"],
  [" ", "9", "10", "  }"],
  [" ", "10", "11", "}"],
];

const TEST_DIFF: DiffLine[] = [
  ["-", "1", "", 'it("backs off", async () => {'],
  ["+", "", "1", 'it("backs off within the jitter window", async () => {'],
  [" ", "2", "2", "  vi.useFakeTimers();"],
  ["-", "3", "", "  void reconnect(LOCAL);"],
  ["+", "", "3", "  const abort = new AbortController();"],
  ["+", "", "4", "  void reconnect(LOCAL, abort.signal);"],
  [" ", "4", "5", "  await vi.advanceTimersByTimeAsync(500);"],
  [" ", "5", "6", "  expect(tryConnect).toHaveBeenCalledTimes(2);"],
  ["+", "", "7", "  abort.abort();"],
  [" ", "6", "8", "});"],
];
