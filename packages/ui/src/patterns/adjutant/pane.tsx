import { LoaderCircle, MessageSquare } from "lucide-react";
import { type MouseEvent, type ReactNode, useRef } from "react";
import { Button } from "#components/button";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerProvider,
  MessageScrollerViewport,
  stopFollowing,
} from "#components/message-scroller";
import { cn } from "#lib/cn";

/**
 * An Adjutant tab: the conversation, over the one input that has the keyboard, a Composer or, while
 * the agent waits for an answer, a Choice. Its rows are UserMessages and AgentTurns.
 */
export function AdjutantPane({
  input,
  older,
  children,
}: {
  input: ReactNode;
  /** OlderMessages. Not one of the rows: as the first one, it would hide that others load above. */
  older?: ReactNode;
  children?: ReactNode;
}) {
  const footer = useRef<HTMLDivElement>(null);

  const onClick = (e: MouseEvent) => {
    // Opening a step must not move it.
    if ((e.target as Element).closest("[aria-expanded]")) stopFollowing(e.currentTarget);
    // A click made with the keyboard (detail 0) keeps its focus, and so does selected text.
    if (e.detail === 0 || !getSelection()?.isCollapsed) return;
    footer.current?.querySelector<HTMLElement>("[data-adjutant-input]")?.focus();
  };

  return (
    // It opens at the end, not at the last turn's start: what the agent waits for is at the end.
    <MessageScrollerProvider autoScroll defaultScrollPosition="end">
      <div className="flex min-h-0 flex-1 flex-col">
        <MessageScroller>
          <MessageScrollerViewport aria-label="Conversation" onClick={onClick}>
            {older}
            <MessageScrollerContent className="mx-auto w-full max-w-180 gap-4 p-6">
              {children}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
        <div ref={footer} className="mx-auto w-full max-w-180 shrink-0 px-6 pb-3">
          {input}
        </div>
      </div>
    </MessageScrollerProvider>
  );
}

/** The top of a conversation whose older messages are not loaded yet. */
export function OlderMessages({
  loading = false,
  onLoad,
}: {
  loading?: boolean;
  onLoad?: () => void;
}) {
  return (
    <div className="flex h-12 shrink-0 items-end justify-center text-sm text-muted-foreground">
      {loading ? (
        <span role="status" className="flex items-center gap-2">
          <LoaderCircle className="size-3 animate-spin" aria-hidden />
          Loading older messages…
        </span>
      ) : (
        <Button variant="link" size="sm" onClick={onLoad}>
          Load older messages
        </Button>
      )}
    </div>
  );
}

/** A speech bubble in the agent's colour: a conversation, not a terminal. */
export function AdjutantIcon({ kind, className }: { kind: string; className?: string }) {
  return (
    <MessageSquare
      size={14}
      className={cn("shrink-0", kind === "claude" && "text-brand-claude", className)}
      data-kind="adjutant"
      aria-hidden
    />
  );
}
