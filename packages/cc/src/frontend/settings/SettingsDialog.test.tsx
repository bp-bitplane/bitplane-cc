import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SHELL, withEdit } from "../../backend/settings/draft";
import { EMPTY_PAGE, type HostSettingsPage } from "../../backend/state/hostSettings";
import { GATEWAY_HELLO } from "../../test/fakeWebSocket";
import { settingsReply } from "../../test/settingsData";
import { dialogProps, TEST_CC, TEST_GATEWAY_URL } from "../../test/settingsDialog";
import { SettingsDialog } from "./SettingsDialog";
import { CC_PAGE, GATEWAY_PAGE, hostPage, type SettingsPageId } from "./settingsView";

const DOC = { terminal: { shell: "/bin/zsh" } };

describe("cc's page", () => {
  it("shows the accent and the keys cc doesn't know, and saves an accent at once", async () => {
    const { actions } = show(CC_PAGE);

    expect(screen.getByRole("heading", { name: /^cc/ })).toHaveTextContent("/localStorage");
    expect(screen.getByText("editor.tabs = 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Accent #ff8a4c" }));
    expect(actions.onAccent).toHaveBeenCalledWith("#ff8a4c");
  });

  it("locks a document that doesn't parse", () => {
    show(CC_PAGE, {
      cc: {
        ...TEST_CC,
        file: {
          status: { invalid: { line: 0, col: 0, message: "Unexpected token" } },
          document: null,
        },
      },
    });

    expect(screen.getByText(/is not valid JSON: Unexpected token/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accent #ff8a4c" })).toBeDisabled();
  });

  it("shows a warning about another key as a notice, not under the accent", () => {
    const message = "gateways must be an object of gateway URLs";
    show(CC_PAGE, {
      cc: { ...TEST_CC, warnings: [{ path: ["gateways"], kind: "invalidValue", message }] },
    });

    expect(screen.getByRole("note")).toHaveTextContent(`gateways: ${message}`);
    expect(screen.getAllByText(message, { exact: false })).toHaveLength(1);
  });
});

describe("the gateway's page", () => {
  it("shows the gateway with its URL, and no way to add, remove or restart it", () => {
    show(GATEWAY_PAGE);

    expect(screen.getByRole("heading", { name: "lab:7422" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "URL" })).toHaveValue(TEST_GATEWAY_URL);
    expect(screen.getByRole("textbox", { name: "URL" })).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: /Add gateway/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove gateway" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Restart gateway" })).not.toBeInTheDocument();
  });

  it("saves a host's icon, and marks a saved one pending", async () => {
    const { actions } = show(GATEWAY_PAGE, { pendingRestart: true });

    const hosts = screen.getByRole("list", { name: "Hosts" });
    expect(
      within(hosts).getByRole("img", { name: "Applies after the gateway restarts" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Icon for local" }));
    await userEvent.click(screen.getByRole("button", { name: "ghost" }));
    expect(actions.gateway.onIcon).toHaveBeenCalledWith("local", "ghost");
  });

  it("disables the icon picker of a gateway too old to save it", () => {
    show(GATEWAY_PAGE, { tooOld: true });

    expect(screen.getByRole("button", { name: "Icon for local" })).toBeDisabled();
  });

  it("renames the gateway in cc's settings", async () => {
    const { actions } = show(GATEWAY_PAGE);

    const name = screen.getByRole("textbox", { name: "Name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Lab{Enter}");
    expect(actions.gateway.onRename).toHaveBeenCalledWith("Lab");
  });
});

describe("the nav", () => {
  const nav = () => within(screen.getByRole("navigation", { name: "Settings pages" }));

  it("selects cc's page, the gateway's and each host's", async () => {
    const { actions } = show(CC_PAGE);

    expect(nav().getByRole("button", { name: "cc" })).toHaveAttribute("aria-current", "page");
    await userEvent.click(nav().getByTitle("lab:7422"));
    await userEvent.click(nav().getByRole("button", { name: /^box/ }));
    expect(actions.onSelect).toHaveBeenNthCalledWith(1, GATEWAY_PAGE);
    expect(actions.onSelect).toHaveBeenNthCalledWith(2, hostPage("box"));
    expect(nav().queryByRole("button", { name: /Add gateway/ })).not.toBeInTheDocument();
  });

  it("shows cc's page for a host the gateway no longer lists", () => {
    show(hostPage("gone"));

    expect(nav().getByRole("button", { name: "cc" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: /^cc/ })).toBeInTheDocument();
  });

  it("marks a host whose settings have a problem, or wait for a restart", () => {
    show(GATEWAY_PAGE, {
      tones: new Map([
        ["local", "destructive"],
        ["box", "pending"],
      ]),
    });

    expect(nav().getByRole("button", { name: /^local/ })).toContainElement(
      nav().getByRole("img", { name: "settings problem" }),
    );
    expect(nav().getByRole("button", { name: /^box/ })).toContainElement(
      nav().getByRole("img", { name: "saved settings not in effect" }),
    );
  });
});

describe("a host's page", () => {
  const page = (extra: Partial<HostSettingsPage> = {}): HostSettingsPage => ({
    ...EMPTY_PAGE,
    settings: settingsReply(DOC),
    ...extra,
  });

  it("shows the daemon and its settings, and saves the draft", async () => {
    const edits = withEdit(DOC, {}, SHELL, "/bin/fish");
    const { actions } = show(hostPage("local"), { hostSettings: page({ edits }) });

    expect(screen.getByRole("region", { name: "Session daemon" })).toHaveTextContent("v1.0.0");
    expect(screen.getByRole("textbox", { name: "Shell" })).toHaveValue("/bin/fish");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(actions.host.onSave).toHaveBeenCalled();
  });

  it("shows a saved change as pending, and asks for the restart that applies it", async () => {
    const { actions } = show(hostPage("local"), {
      hostSettings: page({ settings: settingsReply(DOC, { pendingRestart: true }) }),
    });

    expect(screen.getByText(/Saved, not in effect yet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Restart daemon" }));
    expect(actions.host.onRestart).toHaveBeenCalledWith(false);
  });

  it("warns that a daemon run on the host is restarted there, by hand", () => {
    show(hostPage("local"), {
      run: "user",
      hostSettings: page({ settings: settingsReply(DOC, { pendingRestart: true }) }),
    });

    expect(screen.queryByRole("button", { name: "Restart daemon" })).not.toBeInTheDocument();
    expect(screen.getByText(/Saved, not in effect/)).toHaveTextContent(
      "Saved, not in effect: cc can't restart a daemon run on the host. Restart it on local to apply.",
    );
  });

  it("offers the gateway's newer daemon as an update", async () => {
    const { actions } = show(hostPage("local"), {
      hostSettings: page(),
      gatewayHello: { ...GATEWAY_HELLO, daemonVersion: "1.1.0" },
    });

    await userEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(actions.host.onRestart).toHaveBeenCalledWith(true);
  });

  it("shows the daemon's refusal on the field of its op", () => {
    const edits = withEdit(DOC, {}, SHELL, "fish");
    show(hostPage("local"), {
      hostSettings: page({ edits, invalid: { path: SHELL, message: "must be an absolute path" } }),
    });

    expect(screen.getByRole("textbox", { name: "Shell" })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getAllByText(/must be an absolute path/).length).toBeGreaterThan(0);
  });

  it("locks a file that loads nothing", () => {
    show(hostPage("local"), {
      hostSettings: page({
        settings: settingsReply(null, {
          file: { status: { invalid: { line: 2, col: 1, message: "bad" } }, document: null },
        }),
      }),
    });

    expect(screen.getByText(/is not valid TOML \(line 2, column 1\): bad/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

function show(page: SettingsPageId, options: Omit<Parameters<typeof dialogProps>[0], "page"> = {}) {
  const props = dialogProps({ page, ...options });
  render(<SettingsDialog {...props} />);
  return { actions: props.actions };
}
