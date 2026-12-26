import { AdjutantPane } from "@bitplane/ui/patterns";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AskChoice, ConversationView } from "./ConversationView";
import { FIXTURES, fixture, fixtureTo } from "./claude/fixtures";
import { reduce } from "./claude/reduce";
import { EMPTY_CONVERSATION } from "./conversation";
import type { Answer } from "./record";

const play = (name: string, askNth?: number) => {
  const records = askNth ? fixtureTo(name, "control_request", askNth) : fixture(name);
  return records.reduce(reduce, EMPTY_CONVERSATION);
};
const show = (name: string, askNth?: number) => {
  const conversation = play(name, askNth);
  render(
    <AdjutantPane input={null}>
      <ConversationView
        conversation={conversation}
        kind="claude"
        name="Claude"
        root="/work/greeter"
      />
    </AdjutantPane>,
  );
  return conversation;
};
const choose = (name: string, askNth: number) => {
  const answers: Answer[] = [];
  const conversation = play(name, askNth);
  const ask = conversation.asks[0];
  if (!ask) throw new Error("Nothing is asked");
  render(
    <AskChoice
      ask={ask}
      conversation={conversation}
      name="Claude"
      modes={MODES}
      onAnswer={(a) => answers.push(a)}
    />,
  );
  return answers;
};

const MODES = [
  { value: "default", label: "Ask", offerWith: ["plan"] },
  { value: "acceptEdits", label: "Accept edits", offerWith: ["plan", "edit"] },
  { value: "plan", label: "Plan", offerWith: [] },
];

it.each(FIXTURES)("renders %s to its end without anything left open", (name) => {
  const { turns } = show(name);
  for (const { prompt } of turns) if (prompt) expect(screen.getByText(prompt)).toBeVisible();
  expect(screen.queryByLabelText("Running")).toBeNull();
  expect(screen.queryByLabelText("Waiting for your answer")).toBeNull();
  expect(screen.queryByText("Working…")).toBeNull();
});

it("renders Markdown, and paths as the plane sees them", () => {
  show("text-and-tools");
  expect(screen.getAllByRole("listitem").length).toBeGreaterThan(2);
  expect(screen.getByText("src/greet.ts", { selector: ".font-mono" })).toBeVisible();
});

it("tells the ways a turn ends apart", () => {
  show("stopped");
  expect(screen.getAllByText(/^You stopped Claude/)).toHaveLength(4);
  expect(screen.getAllByText("interrupted")).toHaveLength(2);
});

it.each([
  ["restart", /restarted during this turn/],
  ["turn-limit", /reached the limit of steps/],
  ["failed", /issue with the selected model/],
])("says why the turn in %s ended", (name, why) => {
  show(name);
  expect(screen.getByText(why)).toBeVisible();
});

describe("while something is asked", () => {
  it("shows the edit it is about, and allows it", async () => {
    show("approvals", 1);
    expect(screen.getByLabelText("Waiting for your answer")).toBeVisible();
    expect(screen.getByText('+ return "Hello " + name + "!";')).toBeVisible();
    const answers = choose("approvals", 1);
    await userEvent.click(screen.getByRole("button", { name: /Allow this edit/ }));
    expect(answers).toEqual([{ type: "allow" }]);
  });

  it("shows what a sub-agent wants to run, and which one it is", () => {
    show("sub-agent-approval", 1);
    expect(screen.getByLabelText("Waiting for your answer").parentElement).toHaveTextContent(
      "touch LICENSE",
    );
    choose("sub-agent-approval", 1);
    expect(screen.getByRole("group", { name: /Touch LICENSE file/ })).toBeVisible();
  });

  it("asks one question after the other, and answers them together", async () => {
    const answers = choose("question", 1);
    await userEvent.click(screen.getByRole("button", { name: /Czech/ }));
    expect(answers).toEqual([]);
    const second = screen.getByRole("group", { name: /Which extras/ });
    const [, title, emoji] = within(second).getAllByRole("button");
    if (!title || !emoji) throw new Error("There are fewer options");
    await userEvent.click(emoji);
    await userEvent.click(title);
    expect(title).toHaveAttribute("aria-pressed", "true");
    await userEvent.type(within(second).getByRole("textbox"), "Pirate{Enter}");
    expect(answers).toEqual([
      {
        type: "answers",
        answers: {
          "Which language should greet() use?": ["Czech"],
          "Which extras should greet() support? (select all that apply)": [
            "Titles",
            "Emoji",
            "Pirate",
          ],
        },
      },
    ]);
  });

  it("approves a plan with the permission mode picked", async () => {
    const answers = choose("plan", 1);
    const options = screen.getAllByRole("button").map((button) => button.textContent);
    expect(options[0]).toMatch(/“Ask”/);
    await userEvent.click(screen.getByRole("button", { name: /Accept edits/ }));
    expect(answers).toEqual([{ type: "allow", mode: "acceptEdits" }]);
  });
});
