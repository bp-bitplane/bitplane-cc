import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CreatePlaneDialog, type ProjectsResult } from "./CreatePlaneDialog";
import { type CreateForm, emptyForm } from "./createPlane";

it("makes an empty plane without projects (Create plane)", async () => {
  const { onCreate } = show();

  expect(await screen.findByRole("listbox", { name: "Projects" })).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Branch" })).toBeDisabled();
  expect(screen.getByRole("textbox", { name: "Branch" })).toHaveAttribute(
    "placeholder",
    "Add a project to set a branch",
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Id" }), { target: { value: "scratch" } });
  fireEvent.click(screen.getByRole("button", { name: "Create empty plane" }));

  await waitFor(() =>
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ hostId: "local", id: "scratch", members: [] }),
    ),
  );
});

it("creates from the picked projects, the branch following the id (Create plane: projects picked)", async () => {
  const { onCreate } = show();

  fireEvent.change(screen.getByRole("textbox", { name: "Id" }), {
    target: { value: "login-redesign" },
  });
  fireEvent.click(await screen.findByRole("option", { name: /^bitplane-cc/ }));
  fireEvent.click(screen.getByRole("option", { name: /^bitplane-sessiond/ }));

  const picked = screen.getByRole("list", { name: "Picked projects" });
  expect(
    within(picked)
      .getAllByRole("listitem")
      .map((li) => li.textContent),
  ).toEqual(["bitplane-cc", "bitplane-sessiond"]);
  expect(screen.getByRole("textbox", { name: "Branch" })).toHaveValue("login-redesign");
  fireEvent.click(screen.getByRole("button", { name: "Create plane" }));

  await waitFor(() =>
    expect(onCreate).toHaveBeenCalledWith({
      ...emptyForm("local", ["@bp/bitplane-cc", "@bp/bitplane-sessiond"]),
      id: "login-redesign",
    }),
  );
});

it("keeps an edited branch until reset", async () => {
  show({ initial: { ...emptyForm("local", ["@bp/bitplane-cc"]), id: "login" } });

  const branch = screen.getByRole("textbox", { name: "Branch" });
  fireEvent.change(branch, { target: { value: "feat/login" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Id" }), { target: { value: "other" } });
  expect(branch).toHaveValue("feat/login");
  fireEvent.click(screen.getByRole("button", { name: "reset" }));
  expect(branch).toHaveValue("other");
});

it("searches the projects (Create plane: searching)", async () => {
  show();

  fireEvent.change(await screen.findByRole("combobox", { name: "Search projects" }), {
    target: { value: "dev" },
  });
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
    "device-provisioning-authority@sos/services/",
    "Add path…",
  ]);
});

it("says when no project matches (Create plane: no matching projects)", async () => {
  show();

  fireEvent.change(await screen.findByRole("combobox", { name: "Search projects" }), {
    target: { value: "kiosk" },
  });
  expect(screen.getByText("No projects match “kiosk”")).toBeInTheDocument();
});

it("adds the search as a path", async () => {
  show();

  const search = await screen.findByRole("combobox", { name: "Search projects" });
  fireEvent.change(search, { target: { value: "/repos/kiosk" } });
  fireEvent.click(screen.getByRole("option", { name: "Add path…" }));
  expect(screen.getByRole("button", { name: "Remove /repos/kiosk" })).toBeInTheDocument();
});

it("adds the folder the shell's picker returns, not the search", async () => {
  const pickFolder = vi.fn(async () => "/repos/kiosk");
  show({ pickFolder });

  const search = await screen.findByRole("combobox", { name: "Search projects" });
  fireEvent.change(search, { target: { value: "/repos/other" } });
  fireEvent.click(screen.getByRole("option", { name: "Add path…" }));
  expect(await screen.findByRole("button", { name: "Remove /repos/kiosk" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Remove /repos/other" })).not.toBeInTheDocument();
  expect(pickFolder).toHaveBeenCalledOnce();
});

it("adds nothing when the picker is cancelled", async () => {
  show({ pickFolder: async () => null });

  fireEvent.click(await screen.findByRole("option", { name: "Add path…" }));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument(),
  );
});

it("needs a host, and creates nothing without one (Create plane: id taken, no host)", () => {
  const { onCreate } = show({ initial: { ...emptyForm(null, ["@bp/bitplane-cc"]), id: "login" } });

  expect(screen.getByText("Pick a host")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Create plane" }));
  expect(onCreate).not.toHaveBeenCalled();
});

it("says why the id can't be used, and creates nothing (Create plane: id taken, no host)", () => {
  const { onCreate } = show({
    initial: { ...emptyForm("local"), id: "bitplane-cc-refactor" },
    planeIds: () => ["bitplane-cc-refactor"],
  });

  expect(screen.getByText("bitplane-cc-refactor already exists")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Create empty plane" }));
  expect(onCreate).not.toHaveBeenCalled();
});

it("shows the daemon's answer that the id is taken", async () => {
  const onCreate = vi.fn(async () => ({ kind: "id", message: "scratch already exists" }) as const);
  show({ onCreate });

  fireEvent.change(screen.getByRole("textbox", { name: "Id" }), { target: { value: "scratch" } });
  fireEvent.click(screen.getByRole("button", { name: "Create empty plane" }));
  expect(await screen.findByText("scratch already exists")).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Id" })).toHaveAttribute("aria-invalid", "true");
});

it("says why the projects can't be listed", async () => {
  show({ projects: async () => ({ kind: "failed", error: "bp refused" }) });

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn't list the projects: bp refused",
  );
});

it("reopens with bp's explanation and its log (Create plane: failure)", async () => {
  show({
    initial: { ...emptyForm("local", ["@bp/bitplane-cc"]), id: "login-redesign" },
    failure: {
      envelope: {
        error: "fetch_failed",
        message: "Couldn't fetch @bp/bitplane-cc",
        problems: [{ subject: null, message: "Permission denied (publickey)." }],
        remedy: null,
      },
      log: "git fetch origin",
      retryable: true,
    },
  });

  const failure = (await screen.findAllByRole("alert"))[0] as HTMLElement;
  expect(failure).toHaveTextContent("Couldn't fetch @bp/bitplane-cc");
  expect(failure).toHaveTextContent("Permission denied (publickey).");
  expect(failure).toHaveTextContent("git can't ask for credentials here");
  expect(within(failure).getByRole("log")).toHaveTextContent("git fetch origin");
  expect(screen.getByRole("textbox", { name: "Id" })).toHaveValue("login-redesign");
  expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
});

it("only offers Skip fetch with New or Existing, under Advanced (Create plane: Advanced open)", async () => {
  const { onCreate } = show({
    initial: { ...emptyForm("local", ["@bp/bitplane-cc"]), id: "login" },
  });

  fireEvent.click(screen.getByText("Advanced"));
  const skipFetch = screen.getByRole("checkbox", { name: "Skip fetch" });
  expect(skipFetch).toHaveAttribute("aria-disabled", "true");
  fireEvent.click(screen.getByRole("radio", { name: "New" }));
  fireEvent.click(skipFetch);
  fireEvent.click(screen.getByRole("checkbox", { name: "Skip post-create scripts" }));
  fireEvent.click(screen.getByRole("button", { name: "Create plane" }));

  await waitFor(() =>
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ intent: "require_new", noFetch: true, noScripts: true }),
    ),
  );
});

it("drops the picked projects a host doesn't have, and says so (Create plane: host changed)", async () => {
  show({
    initial: {
      ...emptyForm("build", ["@bp/bitplane-cc", "@sos/services/device-provisioning-authority"]),
      id: "train-embeddings",
    },
  });

  expect(
    await screen.findByText("Not on build, so dropped: device-provisioning-authority"),
  ).toBeInTheDocument();
  const picked = screen.getByRole("list", { name: "Picked projects" });
  expect(
    within(picked)
      .getAllByRole("listitem")
      .map((li) => li.textContent),
  ).toEqual(["bitplane-cc"]);
});

it("creates on the picked host, where an error one can't be picked", async () => {
  const { onCreate } = show({ initial: { ...emptyForm("local"), id: "scratch" } });

  fireEvent.click(screen.getByRole("combobox", { name: "Host" }));
  expect(await screen.findByRole("option", { name: /gpu/ })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  const build = screen.getByRole("option", { name: /build/ });
  // base-ui picks an item on the mouseup that follows its pointerdown.
  fireEvent.pointerDown(build, { pointerType: "mouse" });
  fireEvent.mouseUp(build);
  fireEvent.click(build);
  await waitFor(() =>
    expect(screen.getByRole("combobox", { name: "Host" })).toHaveTextContent("build"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Create empty plane" }));

  await waitFor(() =>
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ hostId: "build" })),
  );
});

it("duplicates a plane's members, leaving id and branch to the user (Duplicate plane)", async () => {
  show({ initial: emptyForm("local", ["@bp/bitplane-cc"]), duplicateOf: "bitplane-git-graph" });

  expect(screen.getByRole("dialog", { name: "Duplicate bitplane-git-graph" })).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Id" })).toHaveValue("");
  expect(await screen.findByRole("button", { name: "Remove @bp/bitplane-cc" })).toBeInTheDocument();
});

it("creates on ⌘↩ from any field", async () => {
  const { onCreate } = show();

  const id = screen.getByRole("textbox", { name: "Id" });
  fireEvent.change(id, { target: { value: "scratch" } });
  fireEvent.keyDown(id, { key: "Enter", metaKey: true });
  await waitFor(() => expect(onCreate).toHaveBeenCalled());
});

const PROJECTS: Record<string, ProjectsResult> = {
  local: {
    kind: "loaded",
    projects: [
      { name: "bp/bitplane-cc", sourceRepoPresent: true },
      { name: "bp/bitplane-sessiond", sourceRepoPresent: true },
      { name: "sos/services/core", sourceRepoPresent: true },
      { name: "sos/services/device-provisioning-authority", sourceRepoPresent: true },
    ],
  },
  build: { kind: "loaded", projects: [{ name: "bp/bitplane-cc", sourceRepoPresent: true }] },
};

type Props = Partial<Parameters<typeof CreatePlaneDialog>[0]> & {
  projects?: (hostId: string) => Promise<ProjectsResult>;
};

function Dialog({ projects, ...props }: Props) {
  return (
    <CreatePlaneDialog
      initial={emptyForm("local")}
      hosts={[
        { id: "local", state: "ready" },
        { id: "build", state: "ready" },
        { id: "gpu", state: "error" },
      ]}
      planeIds={() => []}
      platform="mac"
      loadProjects={projects ?? loadProjects}
      onCreate={async () => undefined}
      onClose={() => {}}
      {...props}
    />
  );
}

function show(props: Props = {}) {
  const onCreate = props.onCreate ?? vi.fn(async (_: CreateForm) => undefined);
  render(<Dialog {...props} onCreate={onCreate} />);
  return { onCreate };
}

async function loadProjects(hostId: string): Promise<ProjectsResult> {
  return PROJECTS[hostId] ?? { kind: "loaded", projects: [] };
}
