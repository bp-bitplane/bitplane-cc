import { expect, openApp, test } from "./fixtures";
import { world } from "./world";

test.beforeEach(async ({ page, backend }) => {
  backend.on(world());
  await openApp(page);
  await page.getByRole("button", { name: /^Settings/ }).click();
});

const settings = (page: import("@playwright/test").Page) =>
  page.getByRole("dialog", { name: "Settings" });

test("opens on this machine's host", async ({ page }) => {
  const dialog = settings(page);
  await expect(dialog.getByRole("heading", { name: "studio · via studio" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "EDITOR value" })).toHaveText("nvim");
  await expect(dialog.getByRole("textbox", { name: "Shell" })).toHaveValue("/bin/zsh");
});

test("the cc page picks an accent", async ({ page }) => {
  const dialog = settings(page);
  await dialog.getByRole("button", { name: "cc", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: /^cc/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Accent #7c8cff" }).click();
  await expect(dialog.getByRole("button", { name: "Accent #7c8cff" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(dialog.getByRole("textbox", { name: "Accent hex" })).toHaveValue("#7c8cff");
});

test("a gateway page shows its URL read-only", async ({ page }) => {
  const dialog = settings(page);
  await dialog.getByRole("button", { name: "ready build" }).click();
  const url = dialog.getByRole("textbox", { name: "URL" });
  await expect(url).toHaveValue("https://build.example:7420");
  await expect(url).not.toBeEditable();
});

test("add gateway asks for a URL", async ({ page }) => {
  const dialog = settings(page);
  await dialog.getByRole("button", { name: "Add gateway" }).click();
  await expect(dialog.getByRole("heading", { name: "Add gateway" })).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "URL" })).toBeEditable();
});

test("Escape closes settings", async ({ page }) => {
  await page.keyboard.press("Escape");
  await expect(settings(page)).toBeHidden();
});
