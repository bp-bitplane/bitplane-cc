import {
  AgentTurn,
  Choice,
  type ChoiceOption,
  DiffCounts,
  Prose,
  StepOutput,
  Steps,
  SubAgentStep,
  Thinking,
  ToolStep,
  TurnError,
  TurnStopped,
  UserMessage,
} from "@bitplane/ui/patterns";
import { type ComponentProps, memo, useCallback, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { PermissionMode } from "../clients/adjutant";
import type {
  AgentPart,
  Ask,
  Conversation,
  Part,
  Question,
  StepState,
  ToolPart,
  Turn,
  TurnEnd,
} from "./conversation";
import type { Answer } from "./record";

/**
 * The turns of a conversation, as the rows of an AdjutantPane. Give it callbacks that stay the same: it
 * is drawn next to a draft that changes with every key.
 */
export const ConversationView = memo(function ConversationView({
  conversation: { turns, asks },
  kind,
  name,
  root,
  status,
  onContinue,
  onRetry,
}: {
  conversation: Conversation;
  /** The agent kind, as KindIcon takes it. */
  kind: string;
  /** What to call the agent, e.g. "Claude". */
  name: string;
  /** Where the agent runs; paths under it are shown relative to it. */
  root: string;
  /** What the running turn says instead of that it works. */
  status?: string;
  onContinue?: () => void;
  onRetry?: () => void;
}) {
  const steps = new Set(turns.flatMap((turn) => turn.parts.map((part) => "id" in part && part.id)));
  // A sub-agent's call has no step of its own, so its card goes where the user looks.
  const cards = asks.filter((ask) => !steps.has(ask.stepId));
  return turns.map((turn, i) => {
    const last = i === turns.length - 1;
    const asked = turn.parts.some((part) => "id" in part && asks.some((a) => a.stepId === part.id));
    return (
      <TurnView
        key={turn.id}
        turn={turn}
        kind={kind}
        name={name}
        root={root}
        asks={asked || last ? asks : NO_ASKS}
        cards={last && cards.length > 0 ? cards : NO_ASKS}
        status={last ? status : undefined}
        onContinue={last ? onContinue : undefined}
        onRetry={last ? onRetry : undefined}
      />
    );
  });
});

/** Drawn again only when it changes: every piece of live text changes the last turn alone. */
const TurnView = memo(function TurnView({
  turn,
  kind,
  name,
  root,
  asks,
  cards,
  status,
  onContinue,
  onRetry,
}: {
  turn: Turn;
  kind: string;
  name: string;
  root: string;
  asks: readonly Ask[];
  /** The asks to show at the turn's end. */
  cards: readonly Ask[];
  status?: string;
  onContinue?: () => void;
  onRetry?: () => void;
}) {
  const relative = useCallback((text: string) => text.replaceAll(`${root}/`, ""), [root]);
  const stopped = turn.end && STOPPED[turn.end.type];
  return (
    <>
      {turn.prompt !== undefined && <UserMessage id={turn.id}>{turn.prompt}</UserMessage>}
      <AgentTurn
        id={`${turn.id}-agent`}
        kind={kind}
        running={!turn.end && asks.length === 0}
        status={status}
        footer={footer(turn)}
      >
        {rows(turn).map(([first, ...more], row) =>
          first.type === "text" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: parts are only ever added at the end
            <Text key={row}>{first.text}</Text>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: parts are only ever added at the end
            <Steps key={row}>
              {[first, ...more].map((part, n) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: parts are only ever added at the end
                <Step key={n} part={part} asks={asks} relative={relative} />
              ))}
            </Steps>
          ),
        )}
        {cards.length > 0 && (
          <Steps>
            {cards.map((ask) => (
              <AskedStep key={ask.id} ask={ask} relative={relative} />
            ))}
          </Steps>
        )}
        {turn.end?.type === "failed" && <TurnError onRetry={onRetry}>{turn.end.message}</TurnError>}
        {stopped && (
          <TurnStopped onContinue={turn.end?.type === "limit" ? onContinue : undefined}>
            {stopped(name)}
          </TurnStopped>
        )}
      </AgentTurn>
    </>
  );
});

/** What the agent waits for, in the Composer's place. Give each ask its own `key`. */
export function AskChoice({
  ask,
  conversation,
  name,
  modes = [],
  onAnswer,
}: {
  ask: Ask;
  conversation: Conversation;
  name: string;
  /** The permission modes the agent has. */
  modes?: readonly PermissionMode[];
  onAnswer: (answer: Answer) => void;
}) {
  if (ask.type === "questions") return <Questions questions={ask.questions} onAnswer={onAnswer} />;

  const parts = conversation.turns.flatMap((turn) => turn.parts);
  const agent = parts.find((part) => part.type === "agent" && part.id === ask.agentStepId);
  const from = agent?.type === "agent" ? `Sub-agent “${agent.task}”: ` : "";
  const { title, cancelLabel, options } = ask.type === "plan" ? plan(modes) : approval(ask, modes);
  const deny = `${cancelLabel}, and tell ${name} what to ${ask.type === "plan" ? "change" : "do instead"}`;
  const choices = [...options, { label: deny }];
  return (
    <Choice
      title={from + title}
      cancelLabel={cancelLabel.toLowerCase()}
      options={choices.map(({ label }, i) => ({ label, input: i === options.length }))}
      onAnswer={(index, message) => onAnswer(options[index]?.answer ?? { type: "deny", message })}
      onCancel={() => onAnswer({ type: "deny" })}
    />
  );
}

function Questions({
  questions,
  onAnswer,
}: {
  questions: readonly Question[];
  onAnswer: (answer: Answer) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const current = questions.find(({ id }) => !(id in answers));
  if (!current) return null;
  const { id, question, options, multiple } = current;
  const choices: ChoiceOption[] = [...options, { label: "Something else…", input: true }];
  const answer = (texts: string[]) => {
    const next = { ...answers, [id]: texts };
    setAnswers(next);
    if (Object.keys(next).length === questions.length) onAnswer({ type: "answers", answers: next });
  };
  const labels = (indexes: number[]) => indexes.flatMap((index) => options[index]?.label ?? []);
  return (
    <Choice
      key={id}
      title={question}
      cancelLabel="skip"
      options={choices}
      onAnswer={(index, text) => answer(text ? [text] : labels([index]))}
      onAnswerAll={
        multiple
          ? (indexes, text) => answer([...labels(indexes), ...(text ? [text] : [])])
          : undefined
      }
      onCancel={() => onAnswer({ type: "deny" })}
    />
  );
}

const Step = memo(function Step({
  part,
  asks,
  relative,
}: {
  part: Part;
  asks: readonly Ask[];
  relative: (text: string) => string;
}) {
  if (!("id" in part)) return <Thinking>{part.text}</Thinking>;
  const ask = asks.find(({ stepId }) => stepId === part.id);
  if (ask) return <AskedStep ask={ask} relative={relative} />;
  if (part.type === "agent") {
    const { id, agent, task, prompt, activity, output } = part;
    return (
      <SubAgentStep
        id={id}
        agent={agent}
        task={task}
        prompt={prompt}
        state={shownState(part.state)}
        activity={activity && relative(activity)}
        stats={stats(part)}
      >
        {output && <Text>{output}</Text>}
      </SubAgentStep>
    );
  }
  return (
    <Call call={part} state={shownState(part.state)} output={part.output} relative={relative} />
  );
});

/** A call that waits for the user, with all of what they allow in view. */
function AskedStep({ ask, relative }: { ask: Ask; relative: (text: string) => string }) {
  switch (ask.type) {
    case "plan":
      return (
        <ToolStep tool="Plan" detail="" state="waiting">
          <div className="p-3">
            <Text>{ask.plan}</Text>
          </div>
        </ToolStep>
      );
    case "questions":
      return (
        <ToolStep tool="Question" detail="" state="waiting">
          <StepOutput>{ask.questions.map(({ question }) => question).join("\n")}</StepOutput>
        </ToolStep>
      );
    case "approval":
      return <Call call={ask} state="waiting" relative={relative} />;
  }
}

function Call({
  call: { tool, detail, diff },
  state,
  output,
  relative,
}: {
  call: Pick<ToolPart, "tool" | "detail" | "diff">;
  state: ComponentProps<typeof ToolStep>["state"];
  output?: string;
  relative: (text: string) => string;
}) {
  const showsDiff = diff && (state === "waiting" || state === "done");
  return (
    <ToolStep
      tool={tool}
      detail={relative(detail)}
      state={state}
      counts={diff && <DiffCounts {...counts(diff)} />}
    >
      {showsDiff ? <Diff lines={diff} /> : <StepOutput>{output || detail}</StepOutput>}
    </ToolStep>
  );
}

const Text = memo(function Text({ children }: { children: string }) {
  return (
    <Prose>
      <Markdown remarkPlugins={[remarkGfm]}>{children}</Markdown>
    </Prose>
  );
});

function Diff({ lines }: { lines: readonly string[] }) {
  return (
    <pre className="m-0 px-3 py-2 font-mono text-sm whitespace-pre-wrap select-text">
      {lines.map((line, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a line is its place in the diff
        <div key={i} className={LINE_COLOURS[line[0] ?? ""]}>
          {line}
        </div>
      ))}
    </pre>
  );
}

type Row = [Part, ...Part[]];

/** Each text on its own, and the thinking and calls between two texts together. */
function rows({ parts, live }: Turn): Row[] {
  const rows: Row[] = [];
  for (const part of live ? [...parts, live] : parts) {
    const row = rows.at(-1);
    if (row && row[0].type !== "text" && part.type !== "text") row.push(part);
    else rows.push([part]);
  }
  return rows;
}

function approval(
  { tool, action }: Extract<Ask, { type: "approval" }>,
  modes: readonly PermissionMode[],
) {
  const allow = { type: "allow" } as const;
  if (action !== "edit") {
    const title = action === "command" ? "Run this command?" : `Allow ${tool}?`;
    return { title, cancelLabel: "Deny", options: [{ label: "Allow once", answer: allow }] };
  }
  const switches = offered(modes, "edit").map(({ value, label }) => ({
    label: `Allow, and switch to “${label}”`,
    answer: { ...allow, mode: value },
  }));
  return {
    title: "Make this edit?",
    cancelLabel: "Deny",
    options: [{ label: "Allow this edit", answer: allow }, ...switches],
  };
}

function plan(modes: readonly PermissionMode[]) {
  const options = offered(modes, "plan").map(({ value, label }) => ({
    label: `Yes, and go on in “${label}”`,
    answer: { type: "allow", mode: value } as const,
  }));
  const yes = { label: "Yes", answer: { type: "allow" } as const };
  return {
    title: "Go ahead with this plan?",
    cancelLabel: "Keep planning",
    options: options.length > 0 ? options : [yes],
  };
}

const offered = (modes: readonly PermissionMode[], approval: string) =>
  modes.filter(({ offerWith }) => offerWith.includes(approval));

// A waiting call without its ask in view: the answer is on its way.
const shownState = (state: StepState) => (state === "waiting" ? "running" : state);

function counts(diff: readonly string[]) {
  const count = (sign: string) => diff.filter((line) => line.startsWith(sign)).length;
  return { added: count("+"), removed: count("-") };
}

function stats({ tools, durationMs }: AgentPart): string | undefined {
  if (tools === undefined || durationMs === undefined) return undefined;
  return `${tools} ${tools === 1 ? "tool" : "tools"} · ${duration(durationMs)}`;
}

function footer({ end, model, durationMs, cost }: Turn): string | undefined {
  if (!end || durationMs === undefined) return undefined;
  return [model, duration(durationMs), cost ? price(cost) : undefined].filter(Boolean).join(" · ");
}

function duration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function price(dollars: number): string {
  return dollars < 0.01 ? "<$0.01" : `$${dollars.toFixed(2)}`;
}

const NO_ASKS: readonly Ask[] = [];

const STOPPED: Partial<Record<TurnEnd["type"], (name: string) => string>> = {
  stopped: (name) => `You stopped ${name}. Edits it already made are kept.`,
  cut: (name) => `The session daemon restarted during this turn, which ended ${name}'s work.`,
  limit: (name) => `${name} reached the limit of steps in one turn and may not be done.`,
};

const LINE_COLOURS: Partial<Record<string, string>> = {
  "+": "text-success",
  "-": "text-destructive",
};
