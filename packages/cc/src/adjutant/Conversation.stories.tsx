import { AdjutantPane, Composer, ContextMeter, RunningAgents } from "@bitplane/ui/patterns";
import { useState } from "react";
import { AskChoice, ConversationView } from "./ConversationView";
import { fixture, fixtureTo } from "./claude/fixtures";
import { reduce } from "./claude/reduce";
import { type AgentPart, EMPTY_CONVERSATION, isRunning } from "./conversation";
import type { AdjutantRecord } from "./record";

/** Recorded Claude Code conversations, turned into UI by the reducer. */
export default {
  title: "Adjutant/Recorded conversations",
  parameters: { layout: "fullscreen" },
};

export const TextAndTools = recording("text-and-tools");
export const Writing = recording("text-and-tools", "stream_event", 70);
export const Approvals = recording("approvals");
export const AsksToEdit = recording("approvals", "control_request");
export const AsksToRun = recording("approvals", "control_request", 2);
export const SubAgentAsks = recording("sub-agent-approval", "control_request");
export const SubAgentApproved = recording("sub-agent-approval");
export const AsksQuestions = recording("question", "control_request");
export const QuestionsAnswered = recording("question");
export const AsksToApprovePlan = recording("plan", "control_request");
export const PlanApproved = recording("plan");
export const Stopped = recording("stopped");
export const SubAgentsWorking = recording("sub-agents", "system", 6);
export const SubAgentsDone = recording("sub-agents");
export const BackgroundCommand = recording("background", "result");
export const BackgroundAgent = recording("background", "result", 3);
export const BackgroundDone = recording("background");
export const CutByRestart = recording("restart", "cut");
export const Resumed = recording("restart");
export const Failed = recording("failed");
export const TurnLimit = recording("turn-limit");

/** A recording up to its `nth` record of a type, or to its end. */
function recording(name: string, type?: string, nth?: number) {
  const records = type ? fixtureTo(name, type, nth) : fixture(name);
  return { render: () => <Recording records={records} /> };
}

function Recording({ records }: { records: AdjutantRecord[] }) {
  const conversation = records.reduce(reduce, EMPTY_CONVERSATION);
  const { turns, asks, contextUsed } = conversation;
  const [draft, setDraft] = useState("");
  const now = records.at(-1)?.at ?? 0;
  const agents = turns
    .flatMap((turn) => turn.parts)
    .filter((part): part is AgentPart => part.type === "agent" && part.state === "running");
  const ask = asks[0];
  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <AdjutantPane
        input={
          ask ? (
            <AskChoice
              key={ask.id}
              ask={ask}
              conversation={conversation}
              name="Claude"
              onAnswer={(answer) => console.log(answer)}
            />
          ) : (
            <Composer
              agentName="Claude"
              value={draft}
              onValueChange={setDraft}
              busy={isRunning(conversation)}
              status={
                <>
                  <RunningAgents
                    agents={agents.map(({ id, agent, task, startedAt }) => ({
                      id,
                      agent,
                      task,
                      elapsed: `${Math.round((now - startedAt) / 1000)}s`,
                    }))}
                  />
                  {contextUsed !== undefined && <ContextMeter used={contextUsed} size={200_000} />}
                </>
              }
            />
          )
        }
      >
        <ConversationView
          conversation={conversation}
          kind="claude"
          name="Claude"
          root="/work/greeter"
          onContinue={() => console.log("continue")}
        />
      </AdjutantPane>
    </div>
  );
}
