import { MessageScroller as MessageScrollerPrimitive } from "@shadcn/react/message-scroller";
import { ArrowDown } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "#lib/cn";
import { Button } from "./button";

const MessageScrollerProvider = MessageScrollerPrimitive.Provider;

function MessageScroller({
  className,
  ...props
}: ComponentProps<typeof MessageScrollerPrimitive.Root>) {
  return (
    <MessageScrollerPrimitive.Root
      data-slot="message-scroller"
      className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", className)}
      {...props}
    />
  );
}

/** `overflow-anchor` is off: Chrome's own correction would fight the scroller's, and WebKit has none. */
function MessageScrollerViewport({
  className,
  ...props
}: ComponentProps<typeof MessageScrollerPrimitive.Viewport>) {
  return (
    <MessageScrollerPrimitive.Viewport
      data-slot="message-scroller-viewport"
      className={cn(
        "flex size-full min-h-0 min-w-0 flex-col overflow-y-auto overscroll-contain [overflow-anchor:none] outline-none contain-content data-pending-scroll:invisible",
        className,
      )}
      {...props}
    />
  );
}

function MessageScrollerContent({
  className,
  ...props
}: ComponentProps<typeof MessageScrollerPrimitive.Content>) {
  return (
    <MessageScrollerPrimitive.Content
      data-slot="message-scroller-content"
      className={cn("flex shrink-0 grow flex-col", className)}
      {...props}
    />
  );
}

/**
 * One row; every child of the content must be one, for the scroller to keep the reader's place. No
 * `content-visibility` as shadcn has: its estimated heights make the view jump when rows load above.
 */
function MessageScrollerItem({
  className,
  ...props
}: ComponentProps<typeof MessageScrollerPrimitive.Item>) {
  return (
    <MessageScrollerPrimitive.Item
      data-slot="message-scroller-item"
      className={cn("min-w-0 shrink-0", className)}
      {...props}
    />
  );
}

/** Goes to the newest message, and is shown only when that is out of view. */
function MessageScrollerButton({
  className,
  ...props
}: Omit<ComponentProps<typeof MessageScrollerPrimitive.Button>, "render" | "children">) {
  return (
    <MessageScrollerPrimitive.Button
      data-slot="message-scroller-button"
      aria-label="Jump to latest"
      title="Jump to latest"
      className={cn(
        "absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-card shadow-sm transition-opacity data-[active=false]:pointer-events-none data-[active=false]:opacity-0",
        className,
      )}
      render={<Button variant="outline" size="icon" />}
      {...props}
    >
      <ArrowDown />
    </MessageScrollerPrimitive.Button>
  );
}

/**
 * Leaves the reader where they are while the conversation grows, from an element in the scroller.
 * `@shadcn/react` has no call for it and only stops on the reader's own wheel, touch or keys.
 */
function stopFollowing(element: Element) {
  element
    .closest("[data-slot=message-scroller-viewport]")
    ?.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
}

export {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  stopFollowing,
};
