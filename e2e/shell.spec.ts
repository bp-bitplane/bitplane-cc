import { session } from "../src/test/builders";
import { expect, openApp, press, selectPlane, test } from "./fixtures";
import { world } from "./world";

test.beforeEach(async ({ page, backend }) => {
  backend.on(world());
  await openApp(page);
  await selectPlane(page, "alpha");
  // The terminal takes focus once attached; a dialog opened before that would lose it.
  await expect(page.getByRole("textbox", { name: "Terminal" })).toBeFocused();
});

test("the palette switches planes", async ({ page }) => {
  await press(page, "palette");
  const palette = page.getByRole("dialog", { name: "Switch to plane" });
  await expect(palette.getByRole("option")).toHaveCount(2);
  await palette.getByRole("combobox").fill("beta");
  await expect(palette.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(palette).toBeHidden();
  await expect(page.getByRole("tablist", { name: "Tabs in beta" })).toBeVisible();
});

test("the launcher opens a terminal in a new tab", async ({ page, backend }) => {
  backend.on({ session_open: () => session(4, "alpha", { name: "logs" }) });
  await press(page, "newTab");
  const launcher = page.getByRole("dialog", { name: "Start in alpha" });
  await expect(launcher.getByRole("option", { name: "Terminal" })).toBeVisible();
  await expect(launcher.getByRole("combobox")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(launcher).toBeHidden();
  await expect(page.getByRole("tab", { name: /logs/ })).toHaveAttribute("aria-selected", "true");
});

test("a session that can't open shows a banner", async ({ page, backend }) => {
  backend.on({
    session_open: () => {
      throw new Error("Couldn't open the session: connection reset");
    },
  });
  await page.getByRole("button", { name: "New session" }).click();
  await expect(
    page.getByRole("dialog", { name: "Start in alpha" }).getByRole("combobox"),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/connection reset/)).toBeVisible();
});

test("closing a busy session asks first", async ({ page, backend }) => {
  backend.on({ session_busy: () => ({ busy: true, processName: "vim" }) });
  const tabs = page.getByRole("main");
  await tabs.getByRole("button", { name: "Close 2 · server" }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm).toContainText("vim");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toBeHidden();
  await expect(tabs.getByRole("tab", { name: "2 · server" })).toBeVisible();
});

test("double-clicking a session tab renames it", async ({ page, backend }) => {
  backend.on({
    session_rename: ({ name }) => session(2, "alpha", { name: name as string | null }),
  });
  await page.getByRole("tab", { name: "2 · server" }).dblclick();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("api");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "2 · api" })).toBeVisible();
});

test("the host filter picks a host on a failing gateway", async ({ page }) => {
  const filter = page.getByRole("combobox", { name: "Host filter" });
  await filter.click();
  await page.getByRole("option", { name: /gpu-1/ }).click();
  await expect(filter).toContainText("gpu-1");
  await expect(
    page.getByRole("navigation", { name: "Planes" }).getByRole("button", { name: "alpha" }),
  ).toBeHidden();
});
