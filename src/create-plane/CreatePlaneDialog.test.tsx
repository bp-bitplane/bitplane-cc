import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dialogs } from "../dialogs/Dialogs";
import { planeKey } from "../store/hosts";
import { openCreateDialog, openDuplicateDialog, useStore } from "../store/store";
import {
  createArgs,
  flush,
  gateway,
  LOCAL,
  mockBackend,
  ownGateway,
  plane,
  planesModel,
  seed,
} from "../test/fixtures";
import { CreatePlaneDialog } from "./CreatePlaneDialog";

const projects = [
  { name: "sos/api", sourceRepoPresent: true },
  { name: "sos/web", sourceRepoPresent: true },
  { name: "lost", sourceRepoPresent: false },
];

describe("CreatePlaneDialog", () => {
  beforeEach(() => {
    seed({
      planes: planesModel([plane("taken")]),
      dialog: { kind: "create", initial: null, failure: null, duplicateOf: null, host: LOCAL },
    });
  });

  describe("Empty", () => {
    it("makes a draft plane, selects it and opens the launcher", async () => {
      const backend = mockBackend();
      render(<CreatePlaneDialog initial={null} failure={null} host={LOCAL} />);
      await userEvent.type(screen.getByRole("textbox", { name: /Id/ }), "scratch");
      await userEvent.click(screen.getByRole("button", { name: "Create" }));
      await flush();
      expect(backend.called("plane_create_draft")[0]?.args).toEqual({ host: LOCAL, id: "scratch" });
      const scratch = planeKey(LOCAL, "scratch");
      expect(useStore.getState().selectedPlaneId).toBe(scratch);
      expect(useStore.getState().dialog).toEqual({ kind: "launcher", planeId: scratch });
      expect(backend.called("session_open")).toHaveLength(0);
    });

    it("validates the id as you type", async () => {
      mockBackend();
      render(<CreatePlaneDialog initial={null} failure={null} host={LOCAL} />);
      const id = screen.getByRole("textbox", { name: /Id/ });
      await userEvent.type(id, "taken");
      expect(screen.getByText("taken already exists")).toBeInTheDocument();
      await userEvent.clear(id);
      await userEvent.type(id, "bp-x");
      expect(screen.getByText(/reserved/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    });
  });

  describe("From projects", () => {
    it("builds every bp create option", async () => {
      const backend = mockBackend({ project_list: () => projects });
      render(<CreatePlaneDialog initial={null} failure={null} host={LOCAL} />);
      await userEvent.click(screen.getByRole("tab", { name: "From projects" }));

      await userEvent.type(screen.getByRole("textbox", { name: "Branch" }), "feat/Login");
      expect(screen.getByRole("textbox", { name: /^Id/ })).toHaveValue("feat-login");

      await userEvent.click(await screen.findByRole("checkbox", { name: "sos/api" }));
      await userEvent.click(screen.getByRole("checkbox", { name: "sos/web" }));
      expect(screen.getByRole("checkbox", { name: "lost" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      await userEvent.type(screen.getByRole("textbox", { name: "Branch for @sos/web" }), "main");

      await userEvent.click(screen.getByRole("radio", { name: "New" }));
      await userEvent.click(screen.getByText("Advanced"));
      await userEvent.click(screen.getByRole("checkbox", { name: "Skip fetch" }));
      await userEvent.click(screen.getByRole("checkbox", { name: "Skip post-create scripts" }));
      await userEvent.click(screen.getByRole("button", { name: "Create plane" }));
      await flush();

      expect(backend.called("plane_create")[0]?.args).toEqual({
        host: LOCAL,
        args: {
          id: "feat-login",
          branch: "feat/Login",
          members: [
            { spec: "@sos/api", branch: null },
            { spec: "@sos/web", branch: "main" },
          ],
          intent: "require_new",
          noFetch: true,
          noScripts: true,
        },
      });
      expect(useStore.getState().selectedPlaneId).toBe(planeKey(LOCAL, "feat-login"));
    });

    it("keeps an edited id when the branch changes", async () => {
      mockBackend({ project_list: () => projects });
      render(<CreatePlaneDialog initial={null} failure={null} host={LOCAL} />);
      await userEvent.click(screen.getByRole("tab", { name: "From projects" }));
      const id = screen.getByRole("textbox", { name: /^Id/ });
      await userEvent.type(id, "mine");
      await userEvent.type(screen.getByRole("textbox", { name: "Branch" }), "feat/x");
      expect(id).toHaveValue("mine");
    });

    it("only offers Skip fetch with New or Existing", async () => {
      mockBackend({ project_list: () => projects });
      render(<CreatePlaneDialog initial={null} failure={null} host={LOCAL} />);
      await userEvent.click(screen.getByRole("tab", { name: "From projects" }));
      await userEvent.click(screen.getByText("Advanced"));
      const skipFetch = () => screen.getByRole("checkbox", { name: "Skip fetch" });
      expect(skipFetch()).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(screen.getByRole("radio", { name: "Existing" }));
      expect(skipFetch()).not.toHaveAttribute("aria-disabled", "true");
    });

    it("requires a branch and a member", async () => {
      const backend = mockBackend({ project_list: () => projects });
      render(<CreatePlaneDialog initial={null} failure={null} host={LOCAL} />);
      await userEvent.click(screen.getByRole("tab", { name: "From projects" }));
      await userEvent.click(screen.getByRole("button", { name: "Create plane" }));
      expect(screen.getByText("Enter a branch")).toBeInTheDocument();
      expect(screen.getByText("Pick at least one project or path")).toBeInTheDocument();
      expect(backend.called("plane_create")).toHaveLength(0);
    });

    it("reopens with the entries and bp's explanation", async () => {
      mockBackend({ project_list: () => projects });
      const args = createArgs("feat-x");
      render(
        <CreatePlaneDialog
          initial={{ ...args, members: [{ spec: "@sos/api", branch: "dev" }] }}
          host={LOCAL}
          failure={{
            envelope: {
              error: "lock_timeout",
              code: 5,
              message: "another bp holds the lock",
              problems: [{ subject: "feat-x", message: "locked by pid 42" }],
              remedy: "Wait for it to finish.",
            },
            log: null,
            retryable: true,
          }}
        />,
      );
      expect(screen.getByRole("tab", { name: "From projects" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      expect(screen.getByRole("textbox", { name: "Branch" })).toHaveValue("feat/x");
      expect(screen.getByRole("textbox", { name: /^Id/ })).toHaveValue("feat-x");
      expect(screen.getByRole("textbox", { name: "Branch for @sos/api" })).toHaveValue("dev");
      expect(screen.getByText("another bp holds the lock")).toBeInTheDocument();
      expect(screen.getByText("locked by pid 42")).toBeInTheDocument();
      expect(screen.getByText("Wait for it to finish.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole("checkbox", { name: "sos/api" })).toBeChecked());
    });
  });

  describe("Duplicate", () => {
    it("starts from the source's members and leaves branch and id to the user", async () => {
      const backend = mockBackend({ project_list: () => projects });
      openDuplicateDialog({ ...plane("source"), members: ["@sos/api", "/repos/web"] });
      render(<Dialogs />);

      expect(screen.getByRole("heading", { name: "Duplicate source" })).toBeInTheDocument();
      expect(screen.queryByRole("tab")).not.toBeInTheDocument();
      const branch = screen.getByRole("textbox", { name: "Branch" });
      expect(branch).toHaveValue("");
      expect(branch).toHaveFocus();
      expect(screen.getByRole("textbox", { name: "Branch for /repos/web" })).toHaveValue("");

      await userEvent.type(branch, "feat/copy");
      expect(screen.getByRole("textbox", { name: /^Id/ })).toHaveValue("feat-copy");
      await userEvent.click(screen.getByRole("button", { name: "Create plane" }));
      await flush();

      expect(backend.called("plane_create")[0]?.args).toEqual({
        host: LOCAL,
        args: {
          id: "feat-copy",
          branch: "feat/copy",
          members: [
            { spec: "@sos/api", branch: null },
            { spec: "/repos/web", branch: null },
          ],
          intent: "resolve",
          noFetch: false,
          noScripts: false,
        },
      });
      expect(useStore.getState().duplicates).toEqual({ [planeKey(LOCAL, "feat-copy")]: "source" });
    });
  });

  describe("Host", () => {
    const SERVER = "http://server:7420";
    const box = { gateway: SERVER, host: "box" };
    const lab = { gateway: SERVER, host: "lab" };
    const slow = { gateway: SERVER, host: "slow" };

    beforeEach(() => {
      seed({
        planes: planesModel([plane("taken")]),
        gateways: [
          ownGateway("studio"),
          gateway(SERVER, "server", [
            { key: box, run: "user", transport: "system" },
            {
              key: lab,
              run: "user",
              transport: "system",
              status: { state: "error", phase: "ssh", message: "refused" },
            },
            { key: slow, run: "user", transport: "system", status: { state: "connecting" } },
          ]),
        ],
      });
    });

    it("starts on the given host, disables failing ones and shows a not-ready one's status", async () => {
      mockBackend();
      render(<CreatePlaneDialog initial={null} failure={null} host={box} />);
      const picker = screen.getByRole("combobox", { name: "Host" });
      expect(picker).toHaveTextContent("box · via server");
      await userEvent.click(picker);
      const option = (name: string) => screen.findByRole("option", { name });
      expect(await option("lab · via server (error)")).toHaveAttribute("aria-disabled", "true");
      expect(await option("slow · via server (connecting)")).not.toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(await option("studio · via studio")).not.toHaveAttribute("aria-disabled", "true");
    });

    it("is required", () => {
      mockBackend();
      render(<CreatePlaneDialog initial={null} failure={null} host={null} />);
      expect(screen.getByText("Pick a host")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    });

    it("creates on the picked host, where the id need only be free", async () => {
      const backend = mockBackend();
      render(<CreatePlaneDialog initial={null} failure={null} host={LOCAL} />);
      await userEvent.click(screen.getByRole("combobox", { name: "Host" }));
      await userEvent.click(await screen.findByRole("option", { name: "box · via server" }));
      await userEvent.type(screen.getByRole("textbox", { name: /Id/ }), "taken");
      expect(screen.queryByText("taken already exists")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Create" }));
      await flush();
      expect(backend.called("plane_create_draft")[0]?.args).toEqual({ host: box, id: "taken" });
    });

    it("defaults to the selected plane's host", () => {
      useStore.setState({ selectedPlaneId: planeKey(box, "web") });
      openCreateDialog();
      expect(useStore.getState().dialog).toMatchObject({ kind: "create", host: box });
    });
  });
});
