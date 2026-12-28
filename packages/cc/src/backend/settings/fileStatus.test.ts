import { fileError, loadsNothing } from "./fileStatus";

it("locks only a file that loads nothing", () => {
  expect(loadsNothing("ok")).toBe(false);
  expect(loadsNothing("missing")).toBe(false);
  expect(loadsNothing({ unreadable: { message: "denied" } })).toBe(true);
});

it("says why a file loads nothing", () => {
  const invalid = { invalid: { line: 2, col: 5, message: "expected a value" } };
  expect(fileError(invalid, "/etc/s.toml", "daemon", "TOML")).toBe(
    "/etc/s.toml is not valid TOML (line 2, column 5): expected a value",
  );
  expect(fileError({ unreadable: { message: "denied" } }, "/etc/s.toml", "daemon", "TOML")).toBe(
    "can't read /etc/s.toml: denied",
  );
  expect(fileError({ newerVersion: { version: 3 } }, "/etc/s.toml", "daemon", "TOML")).toBe(
    "written by a newer daemon (version 3); edit by hand or upgrade",
  );
  expect(fileError("ok", "/etc/s.toml", "daemon", "TOML")).toBeNull();
});

it("names cc's own document as JSON, without a place it doesn't know", () => {
  const invalid = { invalid: { line: 0, col: 0, message: "Unexpected token" } };
  expect(fileError(invalid, "/localStorage", "cc", "JSON")).toBe(
    "/localStorage is not valid JSON: Unexpected token",
  );
});
