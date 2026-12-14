import { expect, openApp, press, selectPlane, test } from "./fixtures";
import { world } from "./world";

test.beforeEach(async ({ page, backend }) => {
  backend.on(world());
  await openApp(page);
  await selectPlane(page, "alpha");
});

test("source control lists each repo's changes and opens one", async ({ page }) => {
  await press(page, "sourceControl");
  const panel = page.getByRole("complementary", { name: "Source control" });
  const api = panel.getByRole("region", { name: "api" });
  await expect(api.getByRole("list", { name: "Staged" })).toContainText("README.md");
  await expect(panel.getByRole("region", { name: "web" })).toContainText("No changes");
  await api.getByRole("button", { name: /main\.rs/ }).click();
  await expect(page.getByRole("tab", { name: /main\.rs/ })).toBeVisible();
});

test("files opens Markdown as a preview", async ({ page }) => {
  await press(page, "files");
  const tree = page.getByRole("complementary", { name: "Files" }).getByRole("tree");
  await tree.getByRole("treeitem", { name: "README.md" }).click();
  await expect(page.getByRole("tab", { name: /README\.md/ })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "of items" })).toBeVisible();
});

test("files opens other text as code", async ({ page }) => {
  await press(page, "files");
  const tree = page.getByRole("complementary", { name: "Files" }).getByRole("tree");
  await tree.getByRole("treeitem", { name: "plane.toml" }).click();
  await expect(page.getByRole("tab", { name: /plane\.toml/ })).toBeVisible();
  await expect(page.getByRole("main").getByRole("code")).toContainText(
    'members = ["@api", "@web"]',
  );
});
