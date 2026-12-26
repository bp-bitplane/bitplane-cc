import type { Meta, StoryContext, StoryObj } from "@storybook/react-vite";
import { createContext, type ReactNode, useContext, useState } from "react";
import {
  AdjutantIcon,
  AdjutantPane,
  type AgentState,
  AgentTurn,
  Banner,
  ChangedFiles,
  Choice,
  Composer,
  ComposerSettings,
  ContextMeter,
  DiffCounts,
  EmptyState,
  OlderMessages,
  Prose,
  type QueuedMessage,
  QueuedMessages,
  type RunningAgent,
  RunningAgents,
  SessionSlot,
  type Skill,
  SkillText,
  StepOutput,
  type StepState,
  Steps,
  SubAgentStep,
  Thinking,
  ToolStep,
  TurnError,
  TurnStopped,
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

interface Harness {
  kind: string;
  name: string;
  models: string[];
  efforts: string[];
  modes: string[];
  /** The mode that never asks. */
  riskyMode: string;
  /** Whether it reports what a turn cost. */
  reportsCost: boolean;
}

/** What each harness's TanStack adapter takes; the toolbar's Harness picks one. */
const HARNESSES: Record<string, Harness> = {
  claude: {
    kind: "claude",
    name: "Claude",
    models: ["Opus", "Opus 1M", "Opus 5.6", "Sonnet", "Sonnet 5.6", "Haiku", "Haiku 5.5", "Fable"],
    efforts: ["Low", "Medium", "High", "Max"],
    modes: ["Ask", "Accept edits", "Plan", "Bypass"],
    riskyMode: "Bypass",
    reportsCost: true,
  },
  codex: {
    kind: "codex",
    name: "Codex",
    models: ["gpt-5.3-codex", "gpt-5.2-codex", "gpt-5.1-codex", "gpt-5.1-codex-mini", "gpt-5.1"],
    efforts: ["Low", "Medium", "High", "Extra high"],
    modes: ["Workspace write", "Read only", "Full access"],
    riskyMode: "Full access",
    reportsCost: false,
  },
  opencode: {
    kind: "opencode",
    name: "OpenCode",
    models: [
      "anthropic/claude-opus-4-5",
      "anthropic/claude-sonnet-4-5",
      "openai/gpt-5.2",
      "openai/gpt-5.1-codex",
      "google/gemini-3-pro-preview",
    ],
    efforts: ["Low", "Medium", "High"],
    modes: ["Ask", "Accept edits", "Bypass"],
    riskyMode: "Bypass",
    reportsCost: true,
  },
};
const CLAUDE = HARNESSES.claude as Harness;
const HarnessContext = createContext(CLAUDE);

/** Draws a story for the harness picked in the toolbar. */
function forHarness(draw: (harness: Harness) => ReactNode) {
  return (_args: unknown, { globals }: StoryContext) => {
    const harness = HARNESSES[globals.harness] ?? CLAUDE;
    return (
      // The key starts the demo's state over, so a model of the last harness doesn't stay picked.
      <HarnessContext.Provider key={harness.kind} value={harness}>
        {draw(harness)}
      </HarnessContext.Provider>
    );
  };
}

export const Empty: StoryObj = {
  name: "New conversation",
  render: forHarness(({ name }) => (
    <AdjutantShell label="New conversation" state="idle">
      <AdjutantPane input={<DemoComposer />}>
        <EmptyState title={`What should ${name} do in this plane?`}>
          <p>It starts in the plane root.</p>
        </EmptyState>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const PickingSkill: StoryObj = {
  name: "Picking a skill",
  render: forHarness(() => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer initial="/re" />}>
        <Explained />
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const SkillsInDraft: StoryObj = {
  name: "Skills in the message",
  render: forHarness(() => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer initial={DRAFT} />}>
        <Explained />
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const Working: StoryObj = {
  name: "Agent working",
  render: forHarness(() => (
    <AdjutantShell state="busy">
      <AdjutantPane input={<DemoComposer busy />}>
        <Explained />
        <Prompt />
        <Turn running>
          <Investigation />
          <Steps>
            <EditSource />
            <EditTest />
            <RunTests state="running" />
          </Steps>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const Done: StoryObj = {
  name: "Turn finished",
  render: forHarness(() => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer />}>
        <Explained />
        <Prompt />
        <Turn time="48s" cost="$0.17">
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
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const AsksEdit: StoryObj = {
  name: "Asks to edit",
  render: forHarness(({ name }) => (
    <AdjutantShell state="waiting">
      <AdjutantPane
        input={
          <Choice
            title={`Edit ${SOURCE}?`}
            cancelLabel="deny"
            options={[
              { label: "Allow this edit" },
              { label: "Allow all edits in this session" },
              { label: `Deny, and tell ${name} what to do instead`, input: true },
            ]}
          />
        }
      >
        <Explained />
        <Prompt />
        <Turn>
          <Investigation />
          <Steps>
            <EditSource state="waiting" />
          </Steps>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const AsksCommand: StoryObj = {
  name: "Asks to run a command",
  render: forHarness(({ name }) => (
    <AdjutantShell state="waiting">
      <AdjutantPane
        input={
          <Choice
            title="Run this command?"
            cancelLabel="deny"
            options={[
              { label: "Allow this command" },
              { label: "Always allow pnpm vitest in this session" },
              { label: `Deny, and tell ${name} what to do instead`, input: true },
            ]}
          />
        }
      >
        <Explained />
        <Prompt />
        <Turn>
          <Investigation />
          <Steps>
            <EditSource />
            <EditTest />
            <RunTests state="waiting" />
          </Steps>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const AsksQuestion: StoryObj = {
  name: "Asks a question",
  render: forHarness(() => (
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
        <Turn>
          <Investigation />
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const AsksForSeveral: StoryObj = {
  name: "Asks a question with several answers",
  render: forHarness(() => (
    <AdjutantShell state="waiting">
      <AdjutantPane
        input={
          <Choice
            title="Which hosts should reconnect on their own?"
            cancelLabel="skip"
            options={[
              { label: "The local one", description: "Its daemon starts with the gateway" },
              { label: "Hosts over ssh", description: "They can ask for a passphrase" },
              { label: "User-run hosts", description: "Someone has to start their daemon" },
              { label: "Something else…", input: true },
            ]}
            onAnswerAll={noop}
          />
        }
      >
        <Explained />
        <Prompt />
        <Turn>
          <Investigation />
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const Denied: StoryObj = {
  name: "Call denied",
  render: forHarness(() => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer />}>
        <Explained />
        <Prompt />
        <Turn time="21s" cost="$0.08">
          <Investigation />
          <Steps>
            <EditSource />
            <RunTests state="denied" />
          </Steps>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const Failed: StoryObj = {
  name: "Turn failed",
  render: forHarness(({ name }) => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer />}>
        <Explained />
        <Prompt />
        <Turn>
          <Investigation />
          <Steps>
            <EditSource />
            <RunTests state="failed" />
          </Steps>
          <TurnError>API Error: 529 Overloaded. {name} gave up after 10 retries.</TurnError>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const SubAgentsRunning: StoryObj = {
  name: "Sub-agents working",
  render: forHarness(() => (
    <AdjutantShell state="busy">
      <AdjutantPane input={<DemoComposer busy agents={RUNNING} />}>
        <Explained />
        <UserMessage>{AGENTS_PROMPT}</UserMessage>
        <Turn running>
          <Prose>
            <p>I'll have three agents look at one part each.</p>
          </Prose>
          <Steps>
            <SubAgentStep {...AGENTS.store} stats="9 tools · 21s">
              <StoreAnswer />
            </SubAgentStep>
            <SubAgentStep
              {...AGENTS.daemon}
              id="agent-daemon"
              state="running"
              activity="Grep onDisconnect"
              stats="14 tools · 38s"
            />
            <SubAgentStep
              {...AGENTS.tests}
              id="agent-tests"
              state="running"
              activity="Bash pnpm vitest run src/hosts"
              stats="6 tools · 38s"
            />
          </Steps>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const SubAgentsDone: StoryObj = {
  name: "Sub-agents finished, one failed",
  render: forHarness(() => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer />}>
        <Explained />
        <UserMessage>{AGENTS_PROMPT}</UserMessage>
        <Turn time="1m 24s" cost="$0.62">
          <Prose>
            <p>I'll have three agents look at one part each.</p>
          </Prose>
          <Steps>
            <SubAgentStep {...AGENTS.store} stats="9 tools · 21s">
              <StoreAnswer />
            </SubAgentStep>
            <SubAgentStep {...AGENTS.daemon} stats="22 tools · 1m 2s">
              <Prose>
                <p>
                  Nothing on the daemon's side retries. It drops the watch when the socket closes.
                </p>
              </Prose>
            </SubAgentStep>
            <SubAgentStep {...AGENTS.tests} state="failed" stats="8 tools · 44s">
              <span className="text-destructive">API Error: 529 Overloaded</span>
            </SubAgentStep>
          </Steps>
          <Prose>
            <p>
              Retries live only in <code>src/hosts/reconnect.ts</code>. The agent that was checking
              the tests failed, so I haven't confirmed what they cover.
            </p>
          </Prose>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const Stopped: StoryObj = {
  name: "Turn stopped",
  render: forHarness(({ name }) => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer />}>
        <Explained />
        <Prompt />
        <Turn>
          <Investigation />
          <Steps>
            <EditSource />
            <SubAgentStep {...AGENTS.tests} state="interrupted" />
            <RunTests state="interrupted" />
          </Steps>
          <TurnStopped>You stopped {name}. Edits it already made are kept.</TurnStopped>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const MaxTurns: StoryObj = {
  name: "Stopped at the turn limit",
  render: forHarness(({ name }) => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer />}>
        <Explained />
        <Prompt />
        <Turn time="6m 12s" cost="$1.84">
          <Investigation />
          <Steps>
            <EditSource />
            <EditTest />
            <RunTests />
          </Steps>
          <TurnStopped onContinue={noop}>
            {name} reached the limit of 50 steps in one turn and may not be done.
          </TurnStopped>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const ContextNearlyFull: StoryObj = {
  name: "Context nearly full",
  render: forHarness(() => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer contextUsed={174_000} />}>
        <Explained />
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const Queued: StoryObj = {
  name: "Queued messages",
  render: forHarness(() => (
    <AdjutantShell state="busy">
      <AdjutantPane input={<DemoComposer busy queued={QUEUED} />}>
        <Explained />
        <Prompt />
        <Turn running>
          <Investigation />
          <Steps>
            <EditSource />
            <RunTests state="running" />
          </Steps>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const Restoring: StoryObj = {
  name: "Restoring a conversation",
  render: forHarness(() => (
    <AdjutantShell state="idle">
      <AdjutantPane
        input={<DemoComposer offline="You can write, but not send yet" contextUsed={null} />}
      >
        <EmptyState tone="loading" title="Loading the conversation…" />
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const LoadingOlder: StoryObj = {
  name: "Loading older messages",
  render: forHarness(() => (
    <AdjutantShell state="idle">
      <AdjutantPane input={<DemoComposer />} older={<OlderMessages loading />}>
        <Explained />
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const Reconnecting: StoryObj = {
  name: "Connection lost",
  render: forHarness(({ name }) => (
    <AdjutantShell
      state="busy"
      banners={
        <Banner tone="warning" actions={[{ label: "Retry now", onClick: noop }]}>
          Lost the connection to the host. Reconnecting…
        </Banner>
      }
    >
      <AdjutantPane
        input={<DemoComposer busy offline="You can write, but not send until cc reconnects" />}
      >
        <Explained />
        <Prompt />
        <Turn running status={`Reconnecting… ${name} keeps working on the host.`}>
          <Investigation />
          <Steps>
            <EditSource />
          </Steps>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

export const ApprovesPlan: StoryObj = {
  name: "Asks to approve a plan",
  render: forHarness(({ name }) => (
    <AdjutantShell state="waiting">
      <AdjutantPane
        input={
          <Choice
            title="Go ahead with this plan?"
            cancelLabel="keep planning"
            options={[
              { label: "Yes, and ask before each edit" },
              { label: "Yes, and accept edits" },
              { label: `Keep planning, and tell ${name} what to change`, input: true },
            ]}
          />
        }
      >
        <Explained />
        <Prompt />
        <Turn>
          <Investigation />
          <Steps>
            <ToolStep tool="Plan" detail="Make reconnect abortable" state="waiting">
              <Plan />
            </ToolStep>
          </Steps>
        </Turn>
      </AdjutantPane>
    </AdjutantShell>
  )),
};

/** An AgentTurn of the picked harness; `time` and `cost` are given once it has ended. */
function Turn({
  time,
  cost,
  ...turn
}: {
  time?: string;
  cost?: string;
  running?: boolean;
  status?: string;
  children: ReactNode;
}) {
  const { kind, models, reportsCost } = useContext(HarnessContext);
  const footer = time && [models[0], time, reportsCost && cost].filter(Boolean).join(" · ");
  return <AgentTurn kind={kind} footer={footer} {...turn} />;
}

function AdjutantShell({
  label = "Fix flaky reconnect test",
  state,
  banners,
  children,
}: {
  label?: string;
  state: AgentState;
  banners?: ReactNode;
  children: ReactNode;
}) {
  const { kind } = useContext(HarnessContext);
  const tab = {
    id: "adjutant",
    label,
    kind,
    slot: <SessionSlot kind={kind} icon={<AdjutantIcon kind={kind} />} agentState={state} />,
  };
  const planes = PLANES.map((plane) =>
    plane.id === PLANE ? { ...plane, tabs: [...PLANE_TABS.slice(0, 2), tab] } : plane,
  );
  return (
    <AppShell planes={planes} plane={PLANE} activeTab={tab.id} banners={banners}>
      {children}
    </AppShell>
  );
}

function DemoComposer({
  busy,
  offline,
  initial = "",
  queued = [],
  agents = [],
  contextUsed = 62_000,
}: {
  busy?: boolean;
  offline?: string;
  initial?: string;
  queued?: QueuedMessage[];
  agents?: RunningAgent[];
  /** `null` while it is not known. */
  contextUsed?: number | null;
}) {
  const harness = useContext(HarnessContext);
  const [draft, setDraft] = useState(initial);
  const [queue, setQueue] = useState(queued);
  const [model, setModel] = useState(harness.models[0] ?? "");
  const [effort, setEffort] = useState("High");
  const [mode, setMode] = useState(harness.modes[0] ?? "");
  const cancel = (id: string) => setQueue(queue.filter((message) => message.id !== id));
  const toDraft = (texts: string[]) => setDraft([...texts, draft].filter(Boolean).join("\n\n"));
  return (
    <>
      <QueuedMessages
        messages={queue}
        skills={SKILLS}
        onCancel={cancel}
        onEdit={(id) => {
          toDraft(queue.filter((message) => message.id === id).map((message) => message.text));
          cancel(id);
        }}
      />
      <Composer
        agentName={harness.name}
        value={draft}
        onValueChange={setDraft}
        skills={SKILLS}
        busy={busy}
        offline={offline}
        onSend={() => {
          if (busy) setQueue([...queue, { id: crypto.randomUUID(), text: draft.trim() }]);
          setDraft("");
        }}
        // Stopping takes the queue back, so that it doesn't start the next turn at once.
        onStop={() => {
          toDraft(queue.map((message) => message.text));
          setQueue([]);
        }}
        status={
          <>
            <RunningAgents agents={agents} />
            {contextUsed !== null && <ContextMeter used={contextUsed} size={200_000} />}
          </>
        }
        controls={
          <ComposerSettings
            settings={[
              {
                label: "Model",
                value: model,
                options: harness.models,
                onChange: setModel,
              },
              {
                label: "Reasoning effort",
                value: effort,
                options: harness.efforts,
                onChange: setEffort,
              },
              {
                label: "Permission mode",
                value: mode,
                options: harness.modes,
                warn: mode === harness.riskyMode,
                onChange: setMode,
              },
            ]}
          />
        }
      />
    </>
  );
}

function StoreAnswer() {
  return (
    <Prose>
      <p>
        <code>src/store/hosts.ts</code> starts <code>reconnect</code> once per lost host and never
        stops it. Removing the host leaves the loop running.
      </p>
    </Prose>
  );
}

function Plan() {
  return (
    <div className="p-3">
      <Prose>
        <ol>
          <li>
            Give <code>reconnect</code> an <code>AbortSignal</code>, and end its loop when it
            aborts.
          </li>
          <li>
            Add jitter to <code>backoff</code>, so hosts don't retry in step.
          </li>
          <li>
            Abort the loop at the end of each test in <code>reconnect.test.ts</code>.
          </li>
          <li>Run the test 50 times to confirm it is no longer flaky.</li>
        </ol>
        <p>
          <code>src/store/hosts.ts</code> is the only other caller. It keeps a controller per host
          and aborts it when the host is removed.
        </p>
      </Prose>
    </div>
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
      <Turn time="6s" cost="$0.05">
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
      </Turn>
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

const AGENTS_PROMPT =
  "Where do we retry lost connections? Check the store, the daemon and the tests.";

const AGENTS = {
  store: {
    agent: "Explore",
    task: "Find retries in the store",
    prompt: "Find every place in src/store that retries a lost host connection.",
  },
  daemon: {
    agent: "Explore",
    task: "Find retries in the daemon",
    prompt: "Check whether bitplane-sessiond retries anything when a client disconnects.",
  },
  tests: {
    agent: "general-purpose",
    task: "Check what the tests cover",
    prompt: "Run the tests in src/hosts and list which retry cases they cover.",
  },
};

const RUNNING: RunningAgent[] = [
  { id: "agent-daemon", ...AGENTS.daemon, elapsed: "38s" },
  { id: "agent-tests", ...AGENTS.tests, elapsed: "38s" },
];

const QUEUED: QueuedMessage[] = [
  { id: "1", text: "Also add a case for a host that is removed while it's retrying" },
  { id: "2", text: "/code-review the branch when you're done" },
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
  denied: "The user refused this command.",
  interrupted: " RUN  v4.1.11\n\n ✓ src/hosts/reconnect.test.ts (3 tests) 214ms",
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

function noop() {}
