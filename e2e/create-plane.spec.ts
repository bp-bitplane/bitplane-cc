import { expect, openApp, press, test } from "./fixtures";
import { world } from "./world";

test.beforeEach(async ({ page, backend }) => {
  backend.on(world());
  await openApp(page);
  await expect(page.getByRole("navigation", { name: "Planes" })).toContainText("alpha");
  await press(page, "createPlane");
});

test("an empty plane needs an id", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Create plane" });
  await expect(dialog.getByRole("button", { name: "Create" })).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Id" }).fill("scratch");
  await expect(dialog.getByRole("button", { name: "Create" })).toBeEnabled();
});

test("a plane from projects derives its id from the branch", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Create plane" });
  await dialog.getByRole("tab", { name: "From projects" }).click();
  await expect(dialog.getByRole("checkbox", { name: "lost" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await dialog.getByRole("textbox", { name: "Branch" }).fill("feat/login");
  await expect(dialog.getByRole("textbox", { name: "Id" })).toHaveValue(/login/);
  await dialog.getByRole("checkbox", { name: "sos/api" }).click();
  await expect(dialog.getByRole("checkbox", { name: "sos/api" })).toBeChecked();
});
