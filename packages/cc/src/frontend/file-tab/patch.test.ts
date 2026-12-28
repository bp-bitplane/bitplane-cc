import { changedLines, renameOf } from "./patch";

const PATCH = [
  "diff --git a/a.ts b/a.ts",
  "--- a/a.ts",
  "+++ b/a.ts",
  "@@ -10,4 +10,5 @@ function f() {",
  " a",
  " b",
  "+c",
  "-d",
  "+e",
  "",
].join("\n");

describe("patch", () => {
  it("counts added and removed lines, not headers", () => {
    expect(changedLines(PATCH)).toBe(3);
  });

  it("reads renames", () => {
    expect(renameOf("rename from a/b.ts\nrename to a/c.ts\n")).toEqual({
      from: "a/b.ts",
      to: "a/c.ts",
    });
    expect(renameOf(PATCH)).toBeNull();
  });
});
