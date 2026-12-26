import {
  AdjutantPane,
  agentKindName,
  Banner,
  Composer,
  ComposerSettings,
  ContextMeter,
  EmptyState,
  QueuedMessages,
  RunningAgents,
} from "@bitplane/ui/patterns";
import { useCallback } from "react";
import type { AdjutantSession } from "../clients/adjutant";
import { useNow } from "../useNow";
import { AskChoice, ConversationView } from "./ConversationView";
import { NEVER_ASKS, skills } from "./claude/options";
import { type Problem, unqueue, write } from "./composing";
import { type AgentPart, type Conversation, EMPTY_CONVERSATION } from "./conversation";
import { composerSettings } from "./settings";
import { useAdjutantSession } from "./useAdjutantSession";

/** The conversation of an Adjutant session, and the input to go on with it. */
export function AdjutantTab({
  hostId,
  session,
  connected,
  onNewTab,
  onRetryDaemon,
}: {
  hostId: string;
  session: AdjutantSession;
  /** Whether cc is connected to the host's daemon. */
  connected: boolean;
  /** Opens another Adjutant tab of the same kind in the plane. */
  onNewTab?: () => void;
  onRetryDaemon?: () => void;
}) {
  const adjutant = useAdjutantSession(hostId, session);
  const { loaded, busy, composing, setComposing } = adjutant;
  const { conversation = EMPTY_CONVERSATION, current = false, options } = loaded ?? {};
  const { turns, asks } = conversation;
  const { queue, sending } = composing;
  const name = agentKindName(session.kind);
  const gone = session.error?.code === "NO_CONVERSATION";
  const commands = skills(options?.commands);
  const ask = current && connected ? asks[0] : undefined;
  const idle = current && connected && !busy && !gone;
  const prompt = turns.at(-1)?.prompt;
  const { say } = adjutant;
  const goOn = useCallback(() => say("Continue"), [say]);
  const retry = useCallback(() => prompt !== undefined && say(prompt), [say, prompt]);
  // One whose arrival is uncertain stays in view until that is known.
  const waiting = sending?.lostOn === undefined ? queue : [sending, ...queue];

  return (
    <section
      aria-label={session.name ?? "New conversation"}
      className="flex min-h-0 flex-1 flex-col"
    >
      {!connected && (
        <Banner
          tone="warning"
          actions={onRetryDaemon ? [{ label: "Retry now", onClick: onRetryDaemon }] : []}
        >
          Lost the connection to the host. Reconnecting…
        </Banner>
      )}
      <Notices session={session} name={name} problem={composing.problem} onNewTab={onNewTab} />
      <AdjutantPane
        input={
          <>
            <QueuedMessages
              messages={waiting.map(({ id, text }) => ({ id, text }))}
              skills={commands}
              onEdit={(id) => setComposing((c) => unqueue(c, id, true))}
              onCancel={(id) => setComposing((c) => unqueue(c, id, false))}
            />
            {ask ? (
              <AskChoice
                key={ask.id}
                ask={ask}
                conversation={conversation}
                name={name}
                modes={options?.permissionModes}
                onAnswer={(answer) => adjutant.answer(ask.id, answer)}
              />
            ) : (
              <Composer
                agentName={name}
                value={composing.draft}
                onValueChange={(draft) => setComposing((c) => write(c, draft))}
                skills={commands}
                busy={busy}
                offline={
                  gone
                    ? "This conversation can't go on"
                    : !connected
                      ? "You can write, but not send until cc reconnects"
                      : !current
                        ? "You can write, but not send yet"
                        : undefined
                }
                onSend={adjutant.submit}
                onStop={adjutant.stop}
                controls={
                  options && (
                    <ComposerSettings
                      settings={composerSettings(
                        options,
                        session.settings,
                        composing.picked,
                        (picked) => setComposing((c) => ({ ...c, picked })),
                      )}
                    />
                  )
                }
                status={
                  <>
                    <Agents conversation={conversation} />
                    {session.context && (
                      <ContextMeter used={session.context.used} size={session.context.max} />
                    )}
                  </>
                }
              />
            )}
          </>
        }
      >
        {turns.length > 0 ? (
          <ConversationView
            conversation={conversation}
            kind={session.kind}
            name={name}
            root={session.root}
            status={connected ? undefined : `Reconnecting… ${name} keeps working on the host.`}
            onContinue={idle ? goOn : undefined}
            onRetry={idle && prompt !== undefined ? retry : undefined}
          />
        ) : current ? (
          <EmptyState title={`What should ${name} do in this plane?`}>
            <p>It starts in the plane root.</p>
          </EmptyState>
        ) : (
          <EmptyState tone="loading" title="Loading the conversation…" />
        )}
      </AdjutantPane>
    </section>
  );
}

/** What is wrong with the session, over its conversation. */
function Notices({
  session: { error, notices, settings },
  name,
  problem,
  onNewTab,
}: {
  session: AdjutantSession;
  name: string;
  problem?: Problem;
  onNewTab?: () => void;
}) {
  const another = onNewTab ? [{ label: "New Adjutant tab", onClick: onNewTab }] : [];
  return (
    <>
      {error?.code === "NO_CONVERSATION" ? (
        <Banner tone="destructive" actions={another}>
          Can't resume: {name} no longer has this conversation. Start a new session to go on.
        </Banner>
      ) : (
        error && (
          <Banner tone="destructive">
            {error.code === "AGENT_TOO_OLD" ? `${name} is too old` : `${name} doesn't run`}:{" "}
            {error.message}
          </Banner>
        )
      )}
      {settings.permissionMode === NEVER_ASKS && (
        <Banner tone="warning">
          {name} runs everything without asking: its own settings turn on <code>{NEVER_ASKS}</code>.
        </Banner>
      )}
      {notices.length > 0 && (
        <Banner tone="warning">
          {notices.map((notice, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lines are only ever added at the end
            <span key={i} className="block">
              {notice}
            </span>
          ))}
        </Banner>
      )}
      {problem &&
        (problem.code === "UNSUPPORTED_COMMAND" ? (
          <Banner tone="warning" actions={another}>
            This command doesn't work in an Adjutant tab. For an empty conversation, open a new one.
          </Banner>
        ) : (
          // The session's own error says it already.
          problem.code !== error?.code && <Banner tone="destructive">{problem.message}</Banner>
        ))}
    </>
  );
}

/** The sub-agents at work; drawn apart, as it counts their seconds. */
function Agents({ conversation: { turns } }: { conversation: Conversation }) {
  const agents = turns
    .flatMap((turn) => turn.parts)
    .filter((part): part is AgentPart => part.type === "agent" && part.state === "running");
  return agents.length > 0 && <Timed agents={agents} />;
}

function Timed({ agents }: { agents: AgentPart[] }) {
  const now = useNow(1000);
  return (
    <RunningAgents
      agents={agents.map(({ id, agent, task, startedAt }) => ({
        id,
        agent,
        task,
        elapsed: elapsed(now - startedAt),
      }))}
    />
  );
}

function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}
