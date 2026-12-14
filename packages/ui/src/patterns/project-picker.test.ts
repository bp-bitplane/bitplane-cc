import { describe, expect, it } from "vitest";
import { matchProject, splitSpec } from "./project-picker";

describe("matchProject", () => {
  const spec = "@sos/services/device-provisioning-authority";

  it("matches substrings and word initials", () => {
    expect(matchProject(spec, "")).toBe(true);
    expect(matchProject(spec, "provisioning")).toBe(true);
    expect(matchProject(spec, "dpa")).toBe(true);
    expect(matchProject(spec, "provisioning auth")).toBe(true);
    expect(matchProject(spec, "Services DPA")).toBe(true);
  });

  it("needs every term", () => {
    expect(matchProject(spec, "provisioning mailer")).toBe(false);
    expect(matchProject(spec, "xyz")).toBe(false);
  });
});

describe("splitSpec", () => {
  it("splits the last segment from its group", () => {
    expect(splitSpec("@sos/services/mailer")).toEqual({ group: "@sos/services/", leaf: "mailer" });
    expect(splitSpec("@sos/cli")).toEqual({ group: "@sos/", leaf: "cli" });
    expect(splitSpec("/Users/me/repo/")).toEqual({ group: "/Users/me/", leaf: "repo" });
  });
});
