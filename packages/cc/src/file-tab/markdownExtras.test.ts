import { splitFrontMatter } from "./markdownExtras";

describe("splitFrontMatter", () => {
  it("takes the keys off the top and leaves the body", () => {
    expect(
      splitFrontMatter('---\nname: plane\ntitle: "A: b"\n# note\nempty:\n---\n\n# Hi\n'),
    ).toEqual({
      entries: [
        ["name", "plane"],
        ["title", "A: b"],
        ["empty", ""],
      ],
      body: "\n# Hi\n",
    });
  });

  it("reads lists, nested keys and multi-line text as written", () => {
    const yaml = [
      "tags:",
      "- a",
      "- b",
      "metadata:",
      "  type: user",
      "folded: >-",
      "  one",
      "  two",
      "literal: |",
      "  one",
      "  two",
      "wrapped: one",
      "  two",
    ];
    expect(splitFrontMatter(`---\r\n${yaml.join("\r\n")}\r\n---\r\n`).entries).toEqual([
      ["tags", "- a\n- b"],
      ["metadata", "type: user"],
      ["folded", "one two"],
      ["literal", "one\ntwo"],
      ["wrapped", "one two"],
    ]);
  });

  it.each([
    ["no fences", "# Hi"],
    ["text between two rules", "---\nJust a sentence.\n---\n"],
    ["an unclosed fence", "---\nname: plane\n"],
    ["fences further down", "# Hi\n\n---\na: b\n---\n"],
  ])("leaves %s alone", (_, source) => {
    expect(splitFrontMatter(source)).toEqual({ entries: [], body: source });
  });
});
