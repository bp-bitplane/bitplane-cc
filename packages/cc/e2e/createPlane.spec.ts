import { expect, type Page, test } from "@playwright/test";

// The protocol can't delete a plane: each run leaves its planes, under fresh ids.
const stamp = Date.now();

test("creates a plane from the sample project through the dialog", async ({ page }) => {
  const id = `e2e-${stamp}`;
  const dialog = await openCreate(page);

  await dialog.getByRole("textbox", { name: "Id" }).fill(id);
  await dialog.getByRole("option", { name: "@sample" }).click();
  await expect(dialog.getByRole("textbox", { name: "Branch" })).toHaveValue(id);
  await dialog.getByRole("button", { name: "Create plane" }).click();

  // Once created, the plane is listed and offers what to start in it.
  await expect(page.getByRole("combobox", { name: `Start in ${id}` })).toBeVisible({
    timeout: 30_000,
  });
  await page.keyboard.press("Escape");
  await expect(planeRow(page, id)).toBeVisible();
  await expect(page.getByRole("heading", { name: `No sessions in ${id}` })).toBeVisible();
});

test("creates an empty plane without projects", async ({ page }) => {
  const id = `e2e-${stamp}-draft`;
  const dialog = await openCreate(page);

  await dialog.getByRole("textbox", { name: "Id" }).fill(id);
  await dialog.getByRole("button", { name: "Create empty plane" }).click();

  await expect(page.getByRole("combobox", { name: `Start in ${id}` })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(planeRow(page, id)).toBeVisible();
});

test("reopens with bp's explanation when it creates nothing", async ({ page }) => {
  const id = `e2e-${stamp}-missing`;
  const dialog = await openCreate(page);

  await dialog.getByRole("textbox", { name: "Id" }).fill(id);
  await dialog.getByRole("option", { name: "@sample" }).click();
  await dialog.getByText("Advanced").click();
  // No such branch exists to check out.
  await dialog.getByRole("radio", { name: "Existing" }).click();
  await dialog.getByRole("button", { name: "Create plane" }).click();

  const reopened = page.getByRole("dialog", { name: "Create plane" });
  await expect(reopened.getByRole("alert").first()).toContainText(`${id} does not exist`, {
    timeout: 30_000,
  });
  await expect(reopened.getByRole("textbox", { name: "Id" })).toHaveValue(id);
});

test("refuses an id that's taken", async ({ page }) => {
  const dialog = await openCreate(page);

  await dialog.getByRole("textbox", { name: "Id" }).fill("testing");
  await expect(dialog.getByText("testing already exists")).toBeVisible();
});

async function openCreate(page: Page) {
  await page.goto("/");
  await expect(planeRow(page, "testing")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+KeyN");
  const dialog = page.getByRole("dialog", { name: "Create plane" });
  await expect(dialog.getByRole("listbox", { name: "Projects" })).toBeVisible();
  return dialog;
}

// The row's name goes on with its badges; where the gateway lists more than one host on the
// same machine, each shows the plane.
function planeRow(page: Page, id: string) {
  return page
    .getByRole("navigation", { name: "Planes" })
    .getByRole("button", { name: new RegExp(`^${id}(\\s|$)`) })
    .first();
}
