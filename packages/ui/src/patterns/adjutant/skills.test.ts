import { describe, expect, it } from "vitest";
import { matchSkills, skillQuery } from "./skills";

describe("skillQuery", () => {
  it("finds the slash word before the caret", () => {
    expect(skillQuery("/", 1)).toEqual({ start: 0, query: "" });
    expect(skillQuery("run /code-re please", 12)).toEqual({ start: 4, query: "code-re" });
  });

  it("ignores paths and finished words", () => {
    expect(skillQuery("src/hosts", 9)).toBeNull();
    expect(skillQuery("/src/hosts", 10)).toBeNull();
    expect(skillQuery("/tdd ", 5)).toBeNull();
  });
});

describe("matchSkills", () => {
  const skills = [{ name: "code-review" }, { name: "review" }, { name: "tdd" }];

  it("puts names that start with the query first", () => {
    expect(matchSkills(skills, "rev").map((s) => s.name)).toEqual(["review", "code-review"]);
  });

  it("has nothing left to offer once the only match is typed in full", () => {
    expect(matchSkills(skills, "tdd")).toEqual([]);
  });
});
