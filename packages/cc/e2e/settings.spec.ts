import type { Settings } from "@bitplane/protocol/schema";
import { expect, type Page, test } from "@playwright/test";
import { withRpc } from "./rpc";
import { newTerminal, openTesting, run, shownTerminal } from "./testing";

// Every test leaves `local`'s settings, and the icon saved for it, as it found them.
test.beforeAll(restoreLocal);
test.afterEach(restoreLocal);

test("a saved env var reaches new sessions once the daemon restarts", async ({ page }) => {
  await openHostPage(page);
  await page.getByRole("button", { name: "Add a variable to [env]" }).click();
  await page.getByRole("textbox", { name: "Add a variable to [env]" }).fill("E2E_VAR");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "E2E_VAR value" }).click();
  await page.getByRole("textbox", { name: "E2E_VAR value" }).fill("hello");
  await page.keyboard.press("Enter");
  await dialog(page).getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByText(/Saved, not in effect yet/)).toBeVisible();
  await expect(nav(page).getByRole("img", { name: "saved settings not in effect" })).toBeVisible();

  await page.getByRole("button", { name: "Restart daemon" }).click();
  await page.getByRole("button", { name: "Restart", exact: true }).click();
  // Read again from the restarted daemon, which runs the saved file.
  await expect(page.getByRole("region", { name: "Session daemon" })).toContainText(
    /Settings\s*in effect/,
    { timeout: 30_000 },
  );
  await expect(page.getByText(/Saved, not in effect yet/)).toBeHidden();

  await page.keyboard.press("Escape");
  // `box`, the gateway's user-run host, lists the same planes.
  await page.getByRole("combobox", { name: "Filter by host" }).click();
  await page.getByRole("option", { name: /^local/ }).click();
  await openTesting(page);
  const session = await newTerminal(page);
  await run(page, "echo E2E_VAR=$E2E_VAR");
  await expect(shownTerminal(page)).toContainText("E2E_VAR=hello");

  const tabs = page.getByRole("tablist", { name: "Tabs in testing" });
  const label = await tabs.getByRole("tab").nth(session.index).getAttribute("aria-label");
  await page.getByRole("button", { name: `Close ${label}` }).click();
  await expect(tabs.getByRole("tab", { name: label ?? "" })).toBeHidden();
});

test("shows the daemon's warning about a shell it won't use", async ({ page }) => {
  await openHostPage(page);
  await page.getByRole("textbox", { name: "Shell" }).fill("fish");
  await dialog(page).getByRole("button", { name: "Save", exact: true }).click();

  const warning = page.getByRole("note").filter({ hasText: "terminal.shell" });
  await expect(warning).toContainText('"fish" is not an absolute path');
  await expect(page.getByRole("textbox", { name: "Shell" })).toHaveValue("fish");
  await expect(page.getByText("No unsaved changes")).toBeVisible();
});

test("keeps an unsaved edit when the file changes under it, and saves it again", async ({
  page,
}) => {
  await openHostPage(page);
  await page.getByRole("textbox", { name: "Claude binary" }).fill("/usr/local/bin/claude");

  // Another client saves first.
  await withRpc("/ws/hosts/local", async (daemon) => {
    const { revision } = (await daemon.call("settings.get")) as { revision: string | null };
    await daemon.call("settings.set", {
      revision,
      ops: [{ op: "set", path: ["env", "E2E_OTHER"], value: "1" }],
    });
  });
  await dialog(page).getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByText(/The file changed since you opened it/)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Claude binary" })).toHaveValue(
    "/usr/local/bin/claude",
  );
  await expect(page.getByRole("button", { name: "E2E_OTHER name" })).toBeVisible();

  await dialog(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("No unsaved changes")).toBeVisible();
  const saved = await withRpc("/ws/hosts/local", (daemon) => daemon.call("settings.get"));
  expect(saved).toMatchObject({
    file: {
      document: {
        env: { E2E_OTHER: "1" },
        agent: { claude: { command: "/usr/local/bin/claude" } },
      },
    },
  });
});

test("opens Settings from the gear and the shortcut, and finds every page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(nav(page).getByRole("button", { name: "cc", exact: true })).toBeFocused();

  await nav(page).getByTitle("127.0.0.1:7422", { exact: true }).click();
  await expect(page.getByRole("list", { name: "Hosts" })).toBeVisible();
  await nav(page)
    .getByRole("button", { name: /^local/ })
    .click();
  await expect(page.getByRole("region", { name: "Session daemon" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();

  await page.keyboard.press(await settingsShortcut(page));
  await expect(dialog(page)).toBeVisible();
  await page.getByRole("button", { name: "Close settings" }).click();
  await expect(dialog(page)).toBeHidden();
});

test("keeps cc's accent and the gateway's name across a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  const accent = () =>
    page.evaluate(() => document.documentElement.style.getPropertyValue("--custom-primary-dark"));
  const before = await accent();

  await page.getByRole("button", { name: "Accent #ff8a4c" }).click();
  await expect.poll(accent).not.toBe(before);
  const picked = await accent();
  await nav(page).getByTitle("127.0.0.1:7422", { exact: true }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Docker lab");
  await page.keyboard.press("Enter");
  await expect(nav(page).getByTitle("Docker lab", { exact: true })).toBeVisible();

  await page.reload();
  expect(await accent()).toBe(picked);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(nav(page).getByTitle("Docker lab", { exact: true })).toBeVisible();
});

test("saves a host's icon on the gateway, pending until it restarts", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await nav(page).getByTitle("127.0.0.1:7422", { exact: true }).click();
  await page.getByRole("button", { name: "Icon for local" }).click();
  await page.getByRole("button", { name: "ghost" }).click();

  const hosts = page.getByRole("list", { name: "Hosts" });
  await expect(
    hosts.getByRole("img", { name: "Applies after the gateway restarts" }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await nav(page).getByTitle("127.0.0.1:7422", { exact: true }).click();
  await expect(
    hosts.getByRole("img", { name: "Applies after the gateway restarts" }),
  ).toBeVisible();
});

async function openHostPage(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await nav(page)
    .getByRole("button", { name: /^local/ })
    .click();
  await expect(page.getByRole("textbox", { name: "Shell" })).toBeVisible();
}

function dialog(page: Page) {
  return page.getByRole("dialog", { name: "Settings" });
}

function nav(page: Page) {
  return page.getByRole("navigation", { name: "Settings pages" });
}

async function settingsShortcut(page: Page) {
  const platform = await page.evaluate(() => navigator.platform);
  return platform.startsWith("Mac") ? "Meta+Comma" : "Control+Shift+Comma";
}

// Empties `local`'s settings but for their `version`, restarts its daemon if that leaves
// changes pending, and removes the icon saved for it.
async function restoreLocal() {
  const pending = await withRpc("/ws/hosts/local", async (daemon) => {
    const settings = (await daemon.call("settings.get")) as Settings;
    const keys = Object.keys(settings.file.document ?? {}).filter((key) => key !== "version");
    if (keys.length === 0) return settings.pendingRestart;
    const saved = (await daemon.call("settings.set", {
      revision: settings.revision,
      ops: keys.map((key) => ({ op: "remove", path: [key] })),
    })) as Settings;
    return saved.pendingRestart;
  });
  await withRpc("/ws", async (gateway) => {
    await gateway.call("gateway.hosts.setIcon", { id: "local", icon: null });
    if (pending) await gateway.call("gateway.hosts.restart", { id: "local" });
  });
  if (pending) await expect.poll(settledLocal, { timeout: 30_000 }).toBe(true);
}

// The restarted daemon answers, and runs what its file says.
async function settledLocal() {
  try {
    return await withRpc("/ws/hosts/local", async (daemon) => {
      const settings = (await daemon.call("settings.get")) as Settings;
      return !settings.pendingRestart;
    });
  } catch {
    return false;
  }
}
