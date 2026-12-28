import { type Conversation, EMPTY_CONVERSATION } from "../conversation";
import type { AdjutantRecord } from "../record";
import { fixture, fixtureTo, recordType } from "./fixtures";
import { reduce } from "./reduce";

const play = (records: AdjutantRecord[], from: Conversation = EMPTY_CONVERSATION) =>
  records.reduce(reduce, from);

describe("text, thinking and tool calls", () => {
  const { turns, ...conversation } = play(fixture("text-and-tools"));

  it("shows each message with what the agent did about it, in order", () => {
    expect(turns).toHaveLength(2);
    expect(turns[0]?.prompt).toMatch(/^Read src\/greet.ts and src\/greet.test.ts/);
    expect(turns[0]?.parts.map((part) => part.type)).toEqual(["tool", "tool", "thinking", "text"]);
    expect(turns[0]?.parts[0]).toMatchObject({
      tool: "Read",
      detail: "/work/greeter/src/greet.ts",
      state: "done",
      output: expect.stringContaining("export function greet"),
    });
    expect(turns[0]?.parts[2]).toMatchObject({
      text: expect.stringMatching(/^I'm thinking about the edge cases/),
    });
  });

  it("marks a call that failed, in a turn that didn't", () => {
    expect(turns[1]?.parts[0]).toMatchObject({
      tool: "Bash",
      detail: "cat src/missing.ts",
      state: "failed",
      output: expect.stringContaining("No such file"),
    });
    expect(turns[1]?.end).toEqual({ type: "done" });
  });

  it("knows what each turn and the conversation cost, and how full the context is", () => {
    expect(turns.map((turn) => turn.model)).toEqual(["claude-haiku-5-5", "claude-haiku-5-5"]);
    expect(turns[0]?.cost).toBeCloseTo(0.00231208);
    expect(turns[1]?.cost).toBeCloseTo(0.00060411);
    expect(conversation.cost).toBeCloseTo(0.00291619);
    expect(conversation.contextUsed).toBeGreaterThan(19_000);
  });
});

describe("text as it is written", () => {
  const records = fixture("text-and-tools");
  const isDelta = (record: AdjutantRecord) => recordType(record) === "stream_event";

  it("grows with every delta, and gives way to the complete message", () => {
    const deltas = records.flatMap((record, i) => (isDelta(record) ? [i] : []));
    const early = play(records.slice(0, (deltas[2] ?? 0) + 1)).turns[0];
    expect(early?.live).toEqual({
      type: "thinking",
      text: "I'm thinking about the edge cases this",
    });
    expect(play(records).turns.some((turn) => turn.live)).toBe(false);
  });

  it("changes nothing in the end, so a client that missed it shows the same", () => {
    expect(play(records.filter((record) => !isDelta(record)))).toEqual(play(records));
  });
});

const playTo = (name: string, type: string, nth?: number) => play(fixtureTo(name, type, nth));
const lastPart = (c: Conversation) => c.turns.at(-1)?.parts.at(-1);

describe("approvals", () => {
  it("waits with the edit in view, and shows its patch once allowed", () => {
    const asked = playTo("approvals", "control_request");
    expect(asked.asks).toEqual([
      {
        type: "approval",
        id: expect.any(String),
        stepId: "toolu_5",
        action: "edit",
        tool: "Edit",
        detail: "/work/greeter/src/greet.ts",
        diff: ['-  return "Hello " + name;', '+  return "Hello " + name + "!";'],
      },
    ]);
    expect(lastPart(asked)).toMatchObject({ tool: "Edit", state: "waiting" });

    const answered = playTo("approvals", "answered");
    expect(answered.asks).toEqual([]);
    expect(lastPart(answered)).toMatchObject({ state: "running" });

    expect(playTo("approvals", "result").turns[0]?.parts.at(-2)).toMatchObject({
      state: "done",
      diff: [
        " export function greet(name: string): string {",
        '-  return "Hello " + name;',
        '+  return "Hello " + name + "!";',
        " }",
      ],
    });
  });

  it("shows a denied call as denied, with the user's reason", () => {
    expect(playTo("approvals", "result", 2).turns[1]?.parts[0]).toMatchObject({
      detail: "touch CHANGELOG.md",
      state: "denied",
      output: expect.stringContaining("We keep the changelog on the website"),
    });
  });

  it("drops an approval that Claude withdraws", () => {
    expect(playTo("approvals", "control_request", 3).asks).toHaveLength(1);
    expect(playTo("approvals", "control_cancel_request").asks).toEqual([]);
  });

  it("withdraws what is still open when Claude is started again", () => {
    const again = reduce(playTo("approvals", "control_request"), {
      at: 0,
      from: "daemon",
      m: { type: "spawn", kind: "claude", version: "2.1.358" },
    });
    expect(again.asks).toEqual([]);
  });
});

describe("questions", () => {
  it("asks them all at once, and keeps the answers in the step", () => {
    expect(playTo("question", "control_request").asks).toMatchObject([
      {
        type: "questions",
        questions: [
          {
            id: "Which language should greet() use?",
            question: "Which language should greet() use?",
            multiple: false,
            options: [
              { label: "English", description: "greet() produces English greetings." },
              { label: "Czech", description: "greet() produces Czech greetings." },
            ],
          },
          { multiple: true, options: [{}, { label: "Titles" }, {}] },
        ],
      },
    ]);
    expect(play(fixture("question")).turns[0]?.parts[0]).toMatchObject({
      detail: "Which language should greet() use?",
      state: "done",
      output: expect.stringContaining('"Czech"'),
    });
  });
});

describe("plans", () => {
  it("asks again after a rejection, and follows the mode it was approved with", () => {
    expect(playTo("plan", "control_request").asks).toMatchObject([
      { type: "plan", plan: expect.stringMatching(/^# Plan: trim the name in greet\(\)/) },
    ]);
    const plan = play(fixture("plan"));
    const plans = plan.turns[0]?.parts.filter((p) => p.type === "tool" && p.tool === "Plan");
    expect(plans).toMatchObject([
      { detail: "Plan: trim the name in greet()", state: "denied" },
      { state: "done" },
    ]);
    expect(plan.permissionMode).toBe("acceptEdits");
  });
});

describe("a turn that ends early", () => {
  it("shows open steps as interrupted when the user stops it, in every phase", () => {
    const { turns, asks } = play(fixture("stopped"));
    expect(turns.map((turn) => turn.end)).toEqual(Array(4).fill({ type: "stopped" }));
    const [writing, running, delegating, waitingForClaude] = turns;
    expect(writing?.parts).toMatchObject([
      { type: "text", text: expect.stringContaining("Hello") },
    ]);
    expect(running?.parts).toMatchObject([{ tool: "Bash", state: "interrupted" }]);
    expect(delegating?.parts).toMatchObject([{ type: "agent", state: "interrupted" }]);
    expect(delegating?.parts[0]).not.toHaveProperty("output");
    expect(waitingForClaude?.parts).toEqual([]);

    const approval = play(fixture("approvals")).turns[2];
    expect(approval?.end).toEqual({ type: "stopped" });
    expect(approval?.parts).toMatchObject([{ detail: "touch NOTES.md", state: "interrupted" }]);
    expect(asks).toEqual([]);
  });

  it("is cut by a daemon restart, and the next message works", () => {
    const { turns } = play(fixture("restart"));
    expect(turns).toMatchObject([
      { end: { type: "cut" }, parts: [{ tool: "Bash", state: "interrupted" }] },
      { end: { type: "done" }, parts: [{ type: "text" }] },
    ]);
  });

  it("says why it failed, once", () => {
    const { turns, contextUsed } = play(fixture("failed"));
    expect(turns).toMatchObject([
      { end: { type: "failed", message: expect.stringMatching(/^There's an issue/) }, parts: [] },
    ]);
    expect(contextUsed).toBeUndefined();
  });

  it("tells the turn limit from a failure", () => {
    const [turn] = play(fixture("turn-limit")).turns;
    expect(turn?.end).toEqual({ type: "limit" });
    expect(turn?.parts).toMatchObject([{ state: "done" }, { state: "done" }]);
  });
});

describe("sub-agents", () => {
  it("shows one line each: what it does, then its answer", () => {
    expect(playTo("sub-agents", "system", 6).turns[0]?.parts).toMatchObject([
      {
        type: "agent",
        agent: "general-purpose",
        task: "Summarize src/greet.ts",
        state: "running",
        activity: "Reading src/greet.ts",
        tools: 1,
      },
      { type: "agent", task: "Summarize README.md", state: "running" },
    ]);
    const parts = play(fixture("sub-agents")).turns[0]?.parts;
    expect(parts?.map((part) => part.type)).toEqual(["agent", "agent", "text"]);
    expect(parts?.[1]).toMatchObject({
      state: "done",
      tools: 1,
      durationMs: 1460,
      output:
        'The README.md in the greeter directory is a one-line description that reads: "Says hello."',
    });
  });

  it("says which sub-agent asks", () => {
    const { asks, turns } = playTo("sub-agent-approval", "control_request");
    expect(asks).toMatchObject([
      { type: "approval", detail: "touch LICENSE", agentStepId: "toolu_1" },
    ]);
    expect(turns[0]?.parts).toMatchObject([{ type: "agent", id: "toolu_1", state: "running" }]);
  });
});

describe("background work", () => {
  it("runs on after its turn, and starts a turn without a message when it ends", () => {
    const between = playTo("background", "result");
    expect(between.background).toEqual([
      { id: expect.any(String), label: "Sleep 5 seconds then echo built" },
    ]);
    expect(between.turns).toMatchObject([
      { end: { type: "done" }, parts: [{ tool: "Bash", state: "running" }, { type: "text" }] },
    ]);

    const { turns, background } = play(fixture("background"));
    expect(background).toEqual([]);
    expect(turns.map((turn) => turn.prompt?.slice(0, 5))).toEqual([
      "Start",
      undefined,
      "Use t",
      undefined,
    ]);
    expect(turns[0]?.parts[0]).toMatchObject({ state: "done" });
    expect(turns[2]?.parts[0]).toMatchObject({
      type: "agent",
      state: "done",
      output: expect.stringContaining("Says hello."),
    });
    expect(turns[3]?.parts).toMatchObject([{ type: "text" }]);
  });

  it("ends with the process it ran in", () => {
    const again = reduce(playTo("background", "result"), {
      at: 0,
      from: "daemon",
      m: { type: "spawn", kind: "claude", version: "2.1.358" },
    });
    expect(again.background).toEqual([]);
    expect(again.turns).toMatchObject([
      { end: { type: "done" }, parts: [{ state: "interrupted" }, {}] },
    ]);
  });
});

describe("records in an unusual order or shape", () => {
  const agentSays = (m: object): AdjutantRecord => ({ at: 0, from: "agent", m });
  const userSays = (id: string): AdjutantRecord => ({
    at: 0,
    from: "client",
    m: { type: "message", id, text: id },
  });
  const agentWrites = (text: string) =>
    agentSays({ type: "assistant", message: { content: [{ type: "text", text }] } });
  const calls = (name: string, input: object) =>
    agentSays({
      type: "assistant",
      message: { content: [{ type: "tool_use", id: "call", name, input }] },
    });
  const result = (total_cost_usd: number) => agentSays({ type: "result", total_cost_usd });

  it("gives a message its own turn when the agent had just started one itself", () => {
    const { turns } = play([
      userSays("next"),
      agentWrites("The build finished."),
      result(1),
      agentSays({ type: "user", isReplay: true, uuid: "next", message: { content: "next" } }),
      agentWrites("Here you go."),
      result(2),
    ]);
    expect(turns).toMatchObject([
      { parts: [{ text: "The build finished." }], end: { type: "done" } },
      { id: "next", prompt: "next", parts: [{ text: "Here you go." }], end: { type: "done" } },
    ]);
    expect(turns[0]).not.toHaveProperty("prompt");
    expect(turns[0]?.id).not.toBe("next");
  });

  it("never counts a negative cost when a killed process left Claude's total lower", () => {
    const { turns, cost } = play([userSays("a"), result(0.5), userSays("b"), result(0.2)]);
    expect(turns.map((turn) => turn.cost)).toEqual([0.5, 0.2]);
    expect(cost).toBe(0.2);
  });

  it("keeps the user's reason for refusing a sub-agent", () => {
    const { turns } = play([
      userSays("a"),
      calls("Agent", { description: "Look around" }),
      agentSays({
        type: "user",
        message: {
          content: [
            { type: "tool_result", tool_use_id: "call", is_error: true, content: "Not now" },
          ],
        },
        tool_result_meta: [{ id: "call", permission_decision: { decision: "reject" } }],
      }),
    ]);
    expect(turns[0]?.parts).toMatchObject([{ type: "agent", state: "denied", output: "Not now" }]);
  });

  it("leaves nothing open when an approval is withdrawn after its turn, or the session closes", () => {
    const asked = playTo("approvals", "control_request");
    const late = [
      result(1),
      agentSays({ type: "control_cancel_request", request_id: asked.asks[0]?.id }),
    ];
    expect(lastPart(play(late, asked))).toMatchObject({ state: "interrupted" });
    const closed = reduce(asked, { at: 0, from: "daemon", m: { type: "closed" } });
    expect(closed.turns.at(-1)?.end).toEqual({ type: "stopped" });
  });

  it("names a plan by its first heading, not by its front matter", () => {
    const plan = "---\nstatus: draft\n---\n\n# Trim the name\n\nSteps";
    expect(lastPart(play([userSays("a"), calls("ExitPlanMode", { plan })]))).toMatchObject({
      detail: "Trim the name",
    });
  });
});

describe("messages it doesn't know", () => {
  const agentSays = (m: unknown): AdjutantRecord => ({ at: 0, from: "agent", m });

  it.each([
    ["a new type", { type: "hologram", content: [1, 2] }],
    ["a new system message", { type: "system", subtype: "weather", tool_use_id: "toolu_5" }],
    [
      "a control request that isn't an approval",
      { type: "control_request", request: { subtype: "x" } },
    ],
    ["no object", null],
    ["a known type in another shape", { type: "assistant", message: { content: [null, 7, {}] } }],
    [
      "an approval in another shape",
      {
        type: "control_request",
        request: {
          subtype: "can_use_tool",
          tool_name: "AskUserQuestion",
          input: { questions: [null] },
        },
      },
    ],
  ])("ignores %s", (_, m) => {
    const before = playTo("approvals", "control_request");
    expect(reduce(before, agentSays(m))).toEqual(before);
  });

  it("ignores new records of the daemon and of clients", () => {
    const before = playTo("approvals", "control_request");
    for (const from of ["daemon", "client"]) {
      expect(reduce(before, { at: 0, from, m: { type: "new" } } as never)).toEqual(before);
    }
  });
});
