import {
  draftValue,
  ENV,
  envRows,
  isEdited,
  rebase,
  renameEnv,
  SHELL,
  toOps,
  unknownKeys,
  valueAt,
  withEdit,
} from "./draft";

const DOC = {
  version: 1,
  env: { PATH: "/bin", EDITOR: "vim" },
  terminal: { shell: "/bin/zsh" },
};

describe("values", () => {
  it("reads a value at its path, undefined when absent", () => {
    expect(valueAt(DOC, ["env", "PATH"])).toBe("/bin");
    expect(valueAt(DOC, ["capture", "enabled"])).toBeUndefined();
    expect(valueAt(DOC, ["env", "PATH", "deeper"])).toBeUndefined();
  });

  it("reads the draft over the file", () => {
    const edits = withEdit(DOC, {}, SHELL, "/bin/fish");
    expect(draftValue(DOC, edits, SHELL)).toBe("/bin/fish");
    expect(draftValue(DOC, withEdit(DOC, {}, SHELL, undefined), SHELL)).toBeUndefined();
  });
});

describe("edits", () => {
  it("drops an edit back to the file's value", () => {
    const edited = withEdit(DOC, {}, SHELL, "/bin/fish");
    expect(isEdited(edited, SHELL)).toBe(true);
    expect(withEdit(DOC, edited, SHELL, "/bin/zsh")).toEqual({});
  });

  it("turns the edits into ops, in the order made", () => {
    let edits = withEdit(DOC, {}, SHELL, "/bin/fish");
    edits = withEdit(DOC, edits, ["env", "EDITOR"], undefined);
    edits = withEdit(DOC, edits, ["env", "HOME"], false);
    expect(toOps(edits)).toEqual([
      { op: "set", path: ["terminal", "shell"], value: "/bin/fish" },
      { op: "remove", path: ["env", "EDITOR"] },
      { op: "set", path: ["env", "HOME"], value: false },
    ]);
  });
});

describe("rebase", () => {
  it("keeps the edits to keys the change left alone, and drops the rest", () => {
    let edits = withEdit(DOC, {}, SHELL, "/bin/fish");
    edits = withEdit(DOC, edits, ["env", "PATH"], "/usr/bin");
    const after = { ...DOC, env: { ...DOC.env, PATH: "/opt/bin" } };
    expect(rebase(DOC, after, edits)).toEqual(withEdit(after, {}, SHELL, "/bin/fish"));
  });

  it("drops an edit the change already made", () => {
    const edits = withEdit(DOC, {}, SHELL, "/bin/fish");
    expect(rebase(DOC, { ...DOC, terminal: { shell: "/bin/fish" } }, edits)).toEqual({});
  });
});

describe("env rows", () => {
  it("lists the file's variables, then added ones, with the draft applied", () => {
    let edits = withEdit(DOC, {}, ["env", "HOME"], "/home/me");
    edits = withEdit(DOC, edits, ["env", "EDITOR"], undefined);
    edits = withEdit(DOC, edits, ["env", "PATH"], false);
    expect(envRows(DOC, edits, ENV)).toEqual([
      { name: "PATH", value: false, edited: true },
      { name: "HOME", value: "/home/me", edited: true },
    ]);
  });

  it("renames a variable, keeping its value", () => {
    const edits = renameEnv(DOC, {}, ENV, "EDITOR", "VISUAL");
    expect(envRows(DOC, edits, ENV)).toEqual([
      { name: "PATH", value: "/bin", edited: false },
      { name: "VISUAL", value: "vim", edited: true },
    ]);
  });
});

it("lists the keys cc has no form for", () => {
  const doc = { ...DOC, terminal: { shell: "/bin/zsh", font: "Mono" }, extra: [1, 2] };
  expect(unknownKeys(doc)).toEqual([
    { key: "terminal.font", value: '"Mono"' },
    { key: "extra", value: "[1,2]" },
  ]);
});

it("lists no keys for a missing document", () => {
  expect(unknownKeys(null)).toEqual([]);
});
