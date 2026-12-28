import { act, render, screen, waitFor } from "@testing-library/react";
import { Effect } from "effect";
import { forwardRef, useEffect, useImperativeHandle } from "react";
import type { Attachments, TerminalSink } from "../../backend/state/Attachments";
import { disposeTerminal } from "./registry";
import { TerminalStack } from "./TerminalStack";

const written: Record<string, string[]> = {};

vi.mock("./registry", () => ({
  terminalCore: (key: string) => Promise.resolve({ key }),
  disposeTerminal: vi.fn(),
}));

// wterm stands in as a div that reports the props it got, ready at 80×24.
vi.mock("@wterm/react", () => ({
  Terminal: forwardRef(function Terminal(
    props: {
      core: { key: string };
      renderingPaused?: boolean;
      onReady?: (term: { cols: number; rows: number }) => void;
      onData?: (data: string) => void;
      onResize?: (cols: number, rows: number) => void;
    },
    ref,
  ) {
    const key = props.core.key;
    useImperativeHandle(ref, () => ({
      write: (data: string | Uint8Array) => {
        written[key] = [
          ...(written[key] ?? []),
          typeof data === "string" ? data : new TextDecoder().decode(data),
        ];
      },
      focus: () => undefined,
    }));
    // biome-ignore lint/correctness/useExhaustiveDependencies: once, as wterm does
    useEffect(() => props.onReady?.({ cols: 80, rows: 24 }), []);
    return (
      <div data-testid={`terminal ${key}`} data-paused={props.renderingPaused ? "" : undefined}>
        <button type="button" onClick={() => props.onData?.("ls\r")}>
          type into {key}
        </button>
        <button type="button" onClick={() => props.onResize?.(100, 30)}>
          resize {key}
        </button>
      </div>
    );
  }),
}));

it("attaches a session the first time it's shown, and draws on its terminal", async () => {
  const { attachments, calls } = fakeAttachments();
  render(<Stack shown="s1" live={["s1"]} attachments={attachments} />);
  await waitFor(() => expect(calls.attach).toEqual([{ session: "s1", cols: 80, rows: 24 }]));
  act(() => {
    calls.sinks.s1?.reset();
    calls.sinks.s1?.write(new TextEncoder().encode("$ "));
  });
  expect(written["box/s1"]).toEqual(["\x1bc\x1b[3J", "$ "]);
});

it("keeps every shown terminal mounted, painting only the visible one", async () => {
  const { attachments, calls } = fakeAttachments();
  const { rerender } = render(<Stack shown="s1" live={["s1", "s2"]} attachments={attachments} />);
  await screen.findByTestId("terminal box/s1");
  rerender(<Stack shown="s2" live={["s1", "s2"]} attachments={attachments} />);
  await screen.findByTestId("terminal box/s2");

  expect(screen.getByTestId("terminal box/s1")).toHaveAttribute("data-paused");
  expect(screen.getByTestId("terminal box/s2")).not.toHaveAttribute("data-paused");
  await waitFor(() => expect(calls.attach.map((a) => a.session)).toEqual(["s1", "s2"]));
  expect(calls.released).toEqual([]);
});

it("sends what's typed and the terminal's size", async () => {
  const { attachments, calls } = fakeAttachments();
  render(<Stack shown="s1" live={["s1"]} attachments={attachments} />);
  (await screen.findByRole("button", { name: "type into box/s1" })).click();
  screen.getByRole("button", { name: "resize box/s1" }).click();

  expect(calls.input).toEqual([{ session: "s1", data: "ls\r" }]);
  expect(calls.resize).toEqual([{ session: "s1", cols: 100, rows: 30 }]);
});

it("releases and disposes the terminal of a session that's gone", async () => {
  const { attachments, calls } = fakeAttachments();
  const { rerender } = render(<Stack shown="s1" live={["s1"]} attachments={attachments} />);
  await screen.findByTestId("terminal box/s1");
  await waitFor(() => expect(calls.attach).toHaveLength(1));
  rerender(<Stack shown={null} live={[]} attachments={attachments} />);

  expect(screen.queryByTestId("terminal box/s1")).toBeNull();
  await waitFor(() => expect(calls.released).toEqual(["s1"]));
  expect(disposeTerminal).toHaveBeenCalledWith("box/s1");
});

it("keeps a host's terminals while its sessions aren't known", async () => {
  const { attachments, calls } = fakeAttachments();
  const { rerender } = render(<Stack shown="s1" live={["s1"]} attachments={attachments} />);
  await screen.findByTestId("terminal box/s1");
  rerender(<Stack shown={null} live={null} attachments={attachments} />);

  expect(screen.getByTestId("terminal box/s1")).toBeInTheDocument();
  expect(calls.released).toEqual([]);
});

// The stack for host `box`, showing session `shown`; `live` null while its sessions aren't known.
function Stack({
  shown,
  live,
  attachments,
}: {
  shown: string | null;
  live: string[] | null;
  attachments: Attachments;
}) {
  return (
    <TerminalStack
      shown={shown === null ? null : { hostId: "box", session: shown }}
      live={new Map(live === null ? [] : [["box", new Set(live)]])}
      attachments={new Map([["box", attachments]])}
      platform="linux"
    />
  );
}

function fakeAttachments() {
  const calls = {
    attach: [] as Array<{ session: string; cols: number; rows: number }>,
    sinks: {} as Record<string, TerminalSink>,
    released: [] as string[],
    input: [] as Array<{ session: string; data: string }>,
    resize: [] as Array<{ session: string; cols: number; rows: number }>,
  };
  const attachments = {
    attach: (session: string, sink: TerminalSink, cols: number, rows: number) =>
      Effect.sync(() => {
        calls.attach.push({ session, cols, rows });
        calls.sinks[session] = sink;
        return Effect.sync(() => {
          calls.released.push(session);
        });
      }),
    input: (session: string, data: Uint8Array) =>
      Effect.sync(() => {
        calls.input.push({ session, data: new TextDecoder().decode(data) });
      }),
    resize: (session: string, cols: number, rows: number) =>
      Effect.sync(() => {
        calls.resize.push({ session, cols, rows });
      }),
  } as unknown as Attachments;
  return { attachments, calls };
}
