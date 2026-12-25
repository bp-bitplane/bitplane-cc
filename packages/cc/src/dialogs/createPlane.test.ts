import {
  createFailure,
  createRequest,
  emptyForm,
  missingProjects,
  planeIdProblem,
} from "./createPlane";

describe("planeIdProblem", () => {
  it.each(["a", "0", "feat-x", "v1.2_rc", "a".repeat(64)])("accepts %s", (id) => {
    expect(planeIdProblem(id, [])).toBeNull();
  });

  it.each([
    ["", "Enter an id"],
    ["-a", "Use lowercase"],
    ["Feat", "Use lowercase"],
    ["a/b", "Use lowercase"],
    ["a".repeat(65), "At most 64"],
    ["bp-x", "reserved"],
  ])("rejects %j", (id, problem) => {
    expect(planeIdProblem(id, [])).toContain(problem);
  });

  it("rejects an existing id", () => {
    expect(planeIdProblem("taken", ["other", "taken"])).toBe("taken already exists");
  });
});

describe("createRequest", () => {
  const form = { ...emptyForm("local", ["@bp/cc", "/repos/x"]), id: "login" };

  it("is bp's create request, the branch following the id", () => {
    expect(createRequest(form)).toEqual({
      members: ["@bp/cc", "/repos/x"],
      branch: "login",
      id: "login",
      here: null,
      intent: "resolve",
      fetch: true,
      run_scripts: true,
    });
  });

  it("takes an edited branch and the advanced options", () => {
    expect(
      createRequest({
        ...form,
        branch: " feat/login ",
        intent: "require_new",
        noFetch: true,
        noScripts: true,
      }),
    ).toMatchObject({
      branch: "feat/login",
      intent: "require_new",
      fetch: false,
      run_scripts: false,
    });
  });

  it("fetches anyway with Auto, which bp refuses without a fetch", () => {
    expect(createRequest({ ...form, noFetch: true })).toMatchObject({ fetch: true });
  });
});

it("finds the picked projects a host doesn't have, keeping paths", () => {
  const projects = [{ name: "bp/cc", sourceRepoPresent: true }];
  expect(missingProjects(["@bp/cc", "@bp/cli", "/repos/x"], projects)).toEqual(["@bp/cli"]);
});

describe("createFailure", () => {
  const envelope = (error: string) => ({ error, message: "m", problems: [], remedy: null });

  it("keeps bp's log only for a create it aborted", () => {
    expect(createFailure(envelope("create_aborted"), "log").log).toBe("log");
    expect(createFailure(envelope("fetch_failed"), "log").log).toBeUndefined();
  });

  it("offers a retry after a lock timeout", () => {
    expect(createFailure(envelope("lock_timeout"), undefined).retryable).toBe(true);
    expect(createFailure(undefined, undefined).retryable).toBe(false);
  });
});
