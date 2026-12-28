import type { SettingsOp } from "@bitplane/protocol/schema";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { SHELL, toOps, withEdit } from "../../../backend/settings/draft";
import { EMPTY_PAGE, type HostSettingsPage } from "../../../backend/state/hostSettings";
import { settingsReply } from "../../../test/settingsData";
import { dialogProps } from "../../../test/settingsDialog";
import { SettingsDialog } from "../SettingsDialog";
import { hostPage } from "../settingsView";

const DOC = {
  env: { PATH: "/bin", EDITOR: "vim" },
  terminal: { shell: "/bin/zsh" },
  agent: { claude: { env: { CLAUDE_DEBUG: "1" } } },
};

describe("the environment", () => {
  it("changes a variable's value", async () => {
    const { saved } = showForm();

    await userEvent.click(envCell("[env]", "EDITOR value"));
    await userEvent.clear(screen.getByRole("textbox", { name: "EDITOR value" }));
    await userEvent.type(screen.getByRole("textbox", { name: "EDITOR value" }), "nano{Enter}");

    expect(await saved()).toEqual([{ op: "set", path: ["env", "EDITOR"], value: "nano" }]);
  });

  it("adds a variable, empty until it gets a value", async () => {
    const { saved } = showForm();

    await userEvent.click(envCell("[env]", "Add a variable to [env]"));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Add a variable to [env]" }),
      "LANG{Enter}",
    );
    await userEvent.click(envCell("[env]", "LANG value"));
    await userEvent.type(screen.getByRole("textbox", { name: "LANG value" }), "C.UTF-8{Enter}");

    expect(await saved()).toEqual([{ op: "set", path: ["env", "LANG"], value: "C.UTF-8" }]);
  });

  it("doesn't add a variable the table already has", async () => {
    const { saved } = showForm();

    await userEvent.click(envCell("[env]", "Add a variable to [env]"));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Add a variable to [env]" }),
      "PATH{Enter}",
    );

    expect(screen.getByText("No unsaved changes")).toBeInTheDocument();
    expect(await saved()).toBeUndefined();
  });

  it("renames a variable, keeping its value", async () => {
    const { saved } = showForm();

    await userEvent.click(envCell("[env]", "EDITOR name"));
    await userEvent.clear(screen.getByRole("textbox", { name: "EDITOR name" }));
    await userEvent.type(screen.getByRole("textbox", { name: "EDITOR name" }), "VISUAL{Enter}");

    expect(await saved()).toEqual([
      { op: "remove", path: ["env", "EDITOR"] },
      { op: "set", path: ["env", "VISUAL"], value: "vim" },
    ]);
  });

  it("unsets a variable, and removes one from the file", async () => {
    const { saved } = showForm();
    const env = screen.getByRole("table", { name: "[env]" });

    await userEvent.click(within(rowOf(env, "EDITOR")).getByRole("button", { name: "unset" }));
    await userEvent.click(within(env).getByRole("button", { name: "Remove PATH" }));

    expect(within(rowOf(env, "EDITOR")).getByText("unset")).toBeInTheDocument();
    expect(await saved()).toEqual([
      { op: "set", path: ["env", "EDITOR"], value: false },
      { op: "remove", path: ["env", "PATH"] },
    ]);
  });

  it("edits Claude terminals' environment in its own table", async () => {
    const { saved } = showForm();

    await userEvent.click(
      within(screen.getByRole("table", { name: "[agent.claude.env]" })).getByRole("button", {
        name: "Remove CLAUDE_DEBUG",
      }),
    );

    expect(await saved()).toEqual([
      { op: "remove", path: ["agent", "claude", "env", "CLAUDE_DEBUG"] },
    ]);
  });
});

describe("the terminal and Claude binary", () => {
  it("sets the shell, and removes it from the file when cleared", async () => {
    const { saved } = showForm();
    const shell = screen.getByRole("textbox", { name: "Shell" });

    await userEvent.clear(shell);
    await userEvent.type(shell, "/bin/fish");
    expect(await saved()).toEqual([{ op: "set", path: ["terminal", "shell"], value: "/bin/fish" }]);

    await userEvent.clear(shell);
    expect(await saved()).toEqual([{ op: "remove", path: ["terminal", "shell"] }]);
  });

  it("warns of a Claude binary that isn't an absolute path or a variable", async () => {
    showForm();
    const binary = screen.getByRole("textbox", { name: "Claude binary" });

    await userEvent.type(binary, "claude");
    expect(screen.getByText(/Must be an absolute path/)).toBeInTheDocument();

    await userEvent.clear(binary);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: TOML's ${VAR}; `{{` types a `{`
    await userEvent.type(binary, "${{HOME}/.local/bin/claude");
    expect(screen.queryByText(/Must be an absolute path/)).not.toBeInTheDocument();
  });

  it("keeps every key typed while the draft catches up", async () => {
    const { saved } = showForm({}, { lag: true });
    const binary = screen.getByRole("textbox", { name: "Claude binary" });

    await userEvent.type(binary, "/bin/claude");

    expect(binary).toHaveValue("/bin/claude");
    await waitFor(async () =>
      expect(await saved()).toEqual([
        { op: "set", path: ["agent", "claude", "command"], value: "/bin/claude" },
      ]),
    );
  });

  it("shows what's in effect now and after a restart", async () => {
    const next = { ...RESOLVED, shell: { path: "/bin/fish", source: "setting" } } as const;
    showForm({ settings: settingsReply(DOC, { next: { ...next, warnings: [] } }) });

    await userEvent.click(screen.getByRole("button", { name: "shell: what's in effect" }));

    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("In effect now/bin/zsh (default)");
    expect(tip).toHaveTextContent("After restart/bin/fish (set here)");
  });
});

describe("the login-shell capture", () => {
  const capture = () =>
    screen.getByRole("checkbox", { name: "Start sessions from my login shell's environment" });
  const timeout = () => screen.getByRole("spinbutton", { name: "Capture timeout in seconds" });

  it("turns the capture off, and drops the edit when turned back on", async () => {
    const { saved } = showForm();

    await userEvent.click(capture());
    expect(timeout()).toBeDisabled();
    expect(await saved()).toEqual([{ op: "set", path: ["capture", "enabled"], value: false }]);

    await userEvent.click(capture());
    expect(screen.getByText("No unsaved changes")).toBeInTheDocument();
  });

  it("saves a whole number of seconds", async () => {
    const { saved } = showForm();

    // `clear` can't select a number input's text in jsdom; the default is one digit.
    await userEvent.type(timeout(), "{Backspace}12");

    expect(await saved()).toEqual([{ op: "set", path: ["capture", "timeout_secs"], value: 12 }]);
  });

  it("rejects a timeout that isn't whole seconds, and shows the saved one once left", async () => {
    showForm();

    await userEvent.type(timeout(), "{Backspace}12.5");

    expect(timeout()).toHaveValue(12.5);
    expect(timeout()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/whole number of seconds/)).toBeInTheDocument();
    expect(screen.getByText("No unsaved changes")).toBeInTheDocument();

    await userEvent.tab();
    expect(timeout()).toHaveValue(5);
    expect(screen.queryByText(/whole number of seconds/)).not.toBeInTheDocument();
  });

  it("shows the file's timeout again on discard", async () => {
    showForm();

    await userEvent.type(timeout(), "{Backspace}12");
    await userEvent.tab();
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));

    expect(timeout()).toHaveValue(5);
  });

  it("shows a failed capture in effect", () => {
    showForm({
      settings: settingsReply(DOC, {
        effective: {
          ...RESOLVED,
          capture: { ...RESOLVED.capture, status: { failed: "timed out" } },
        },
      }),
    });

    expect(
      screen.getByText(/Sessions are using the daemon's own environment: timed out/),
    ).toBeInTheDocument();
  });
});

describe("a refused op", () => {
  it("shows on the capture field", () => {
    showForm({ invalid: { path: ["capture", "timeout_secs"], message: "must be 1 to 120" } });

    expect(screen.getByRole("spinbutton", { name: "Capture timeout in seconds" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByText("must be 1 to 120")).toBeInTheDocument();
  });

  it("shows on its env variable's row", () => {
    showForm({ invalid: { path: ["env", "EDITOR"], message: "PATH-like value expected" } });

    const env = screen.getByRole("table", { name: "[env]" });
    expect(within(rowOf(env, "EDITOR")).getByText("PATH-like value expected")).toBeInTheDocument();
    expect(
      within(rowOf(env, "PATH")).queryByText("PATH-like value expected"),
    ).not.toBeInTheDocument();
  });
});

describe("the save bar", () => {
  it("counts the unsaved changes, and discards them", async () => {
    showForm();

    await userEvent.clear(screen.getByRole("textbox", { name: "Shell" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /login shell's environment/ }));
    expect(screen.getByText("2 unsaved changes")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByText("No unsaved changes")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Shell" })).toHaveValue("/bin/zsh");
  });

  it("disables Save while a save is under way", () => {
    showForm({
      saving: true,
      edits: withEdit(DOC, {}, SHELL, undefined),
    });

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Discard" })).toBeEnabled();
  });

  it("says why the last save failed", () => {
    showForm({ saveError: "the connection closed" });

    expect(screen.getByText("Couldn't save: the connection closed")).toBeInTheDocument();
  });
});

describe("notices", () => {
  it("says the file changed under the draft", () => {
    showForm({ conflict: true });

    expect(screen.getByText(/The file changed since you opened it/)).toBeInTheDocument();
  });

  it("lists the daemon's warnings by key", () => {
    showForm({
      settings: settingsReply(DOC, {
        next: {
          ...RESOLVED,
          warnings: [{ path: ["env", "PATH"], kind: "invalidValue", message: "not absolute" }],
        },
      }),
    });

    expect(screen.getByText("env.PATH")).toBeInTheDocument();
    expect(screen.getByText(/: not absolute/)).toBeInTheDocument();
  });

  it("says why the settings couldn't be read, with no form", () => {
    showForm({ settings: undefined, loadError: "the daemon isn't connected" });

    expect(
      screen.getByText("Couldn't read the settings: the daemon isn't connected"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Shell" })).not.toBeInTheDocument();
  });

  it("lists the keys the form doesn't cover, but not the file's version", () => {
    showForm({ settings: settingsReply({ ...DOC, version: 1, extra: { on: true } }) });

    const others = screen.getByRole("group", { name: "Other keys" });
    expect(others).toHaveTextContent("extra.on = true");
    expect(others).not.toHaveTextContent("version");
  });
});

it("locks every field of a file that loads nothing", () => {
  showForm({
    settings: settingsReply(DOC, {
      file: { status: { newerVersion: { version: 9 } }, document: DOC },
    }),
  });

  const env = screen.getByRole("table", { name: "[env]" });
  expect(within(env).getByRole("button", { name: "PATH value" })).toBeDisabled();
  expect(within(env).queryByRole("button", { name: "Remove PATH" })).not.toBeInTheDocument();
  expect(
    within(env).queryByRole("button", { name: "Add a variable to [env]" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("spinbutton", { name: "Capture timeout in seconds" })).toBeDisabled();
});

const RESOLVED = settingsReply(DOC).effective;

// The Settings dialog on a host page that keeps its draft, as the app does; with `lag` the draft
// arrives a task after each edit, as it does through the atoms. `saved` presses Save and gives
// the ops it would send.
function showForm(initial: Partial<HostSettingsPage> = {}, { lag = false } = {}) {
  let sent: SettingsOp[] | undefined;

  function Harness() {
    const [page, setPage] = useState<HostSettingsPage>({
      ...EMPTY_PAGE,
      settings: settingsReply(DOC),
      ...initial,
    });
    const props = dialogProps({
      page: hostPage("local"),
      hostSettings: page,
      hostActions: {
        onEdit: (edits) => {
          const apply = () => setPage((p) => ({ ...p, edits }));
          if (lag) setTimeout(apply);
          else apply();
        },
        onSave: () => {
          sent = toOps(page.edits);
        },
        onDiscard: () => setPage((p) => ({ ...p, edits: {} })),
      },
    });
    return <SettingsDialog {...props} />;
  }

  render(<Harness />);
  return {
    saved: async () => {
      sent = undefined;
      const save = screen.getByRole("button", { name: "Save" });
      if (!(save as HTMLButtonElement).disabled) await userEvent.click(save);
      return sent;
    },
  };
}

function envCell(table: string, name: string) {
  return within(screen.getByRole("table", { name: table })).getByRole("button", { name });
}

function rowOf(table: HTMLElement, name: string) {
  const row = within(table)
    .getByRole("button", { name: `${name} name` })
    .closest("tr");
  if (!row) throw new Error(`no row for ${name}`);
  return row;
}
