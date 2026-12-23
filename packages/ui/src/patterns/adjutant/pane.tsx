import { MessageSquare } from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useRef } from "react";
import { cn } from "#lib/cn";

/**
 * An Adjutant tab: the conversation, over the one input that has the keyboard, a Composer or, while
 * Claude waits for an answer, a Choice. The conversation opens at its end and follows it as it
 * grows, until the user scrolls up or opens a step.
 */
export function AdjutantPane({ input, children }: { input: ReactNode; children?: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const footer = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  useEffect(() => {
    if (!scroller.current || !content.current) return;
    const observer = new ResizeObserver(() => {
      if (following.current) scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
    });
    observer.observe(scroller.current);
    observer.observe(content.current);
    return () => observer.disconnect();
  }, []);

  const onScroll = () => {
    const el = scroller.current;
    if (el) following.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END;
  };

  const onClick = (e: MouseEvent) => {
    if ((e.target as Element).closest("[aria-expanded]")) following.current = false;
    // A click made with the keyboard (detail 0) keeps its focus, and so does selected text.
    if (e.detail === 0 || !getSelection()?.isCollapsed) return;
    footer.current?.querySelector<HTMLElement>("[data-adjutant-input]")?.focus();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: a click only hands the focus back to the input */}
      <div
        ref={scroller}
        role="log"
        aria-label="Conversation"
        onScroll={onScroll}
        onClick={onClick}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
      >
        <div
          ref={content}
          className="mx-auto flex w-full max-w-180 shrink-0 grow flex-col gap-4 p-6"
        >
          {children}
        </div>
      </div>
      <div ref={footer} className="mx-auto w-full max-w-180 shrink-0 px-6 pb-3">
        {input}
      </div>
    </div>
  );
}

/** A speech bubble in Claude's colour: a conversation, not a terminal. */
export function AdjutantIcon({ className }: { className?: string }) {
  return (
    <MessageSquare
      size={14}
      className={cn("shrink-0 text-brand-claude", className)}
      data-kind="adjutant"
      aria-hidden
    />
  );
}

/** How close to the end, in px, still counts as reading along. */
const NEAR_END = 24;
