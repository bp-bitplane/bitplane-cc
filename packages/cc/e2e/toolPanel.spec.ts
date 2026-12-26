import { expect, test } from "@playwright/test";
import { MEMBER, newTerminal, openTesting, panel, pickTool, run } from "./testing";

test("the tool panel follows a file through git status and Files, and keeps its tool", async ({
  page,
}) => {
  const name = `e2e-${Date.now()}.txt`;
  await page.goto("/");
  await openTesting(page);

  await pickTool(page, "Source control");
  const repo = panel(page, "Source control").getByRole("region", { name: MEMBER });
  await expect(repo).toBeVisible();

  const session = await newTerminal(page);
  await run(page, `echo hi > ${MEMBER}/${name}`);

  // Both tools learn of the file from their watches.
  const untracked = repo.getByRole("list", { name: "Untracked" }).getByTitle(name);
  await expect(untracked).toBeVisible();
  await pickTool(page, "Files");
  const files = panel(page, "Files");
  await files.locator(`[data-item-path="${MEMBER}/"]`).click();
  await expect(files.locator(`[data-item-path="${MEMBER}/${name}"]`)).toBeVisible();

  await pickTool(page, "Source control");
  await untracked.click();
  const tabs = page.getByRole("tablist", { name: "Tabs in testing" });
  await expect(tabs.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("region", { name })).toContainText("hi");

  await tabs.getByRole("tab").nth(session.index).click();
  await run(page, `rm ${MEMBER}/${name}`);
  await expect(untracked).toHaveCount(0);
  await pickTool(page, "Files");
  await expect(files.locator(`[data-item-path="${MEMBER}/${name}"]`)).toHaveCount(0);

  await page.reload();
  await expect(panel(page, "Files")).toBeVisible();
  await expect(page.getByRole("button", { name: "Files" })).toHaveAttribute("aria-pressed", "true");

  // The file tab comes back, showing that its file is gone.
  await openTesting(page);
  await tabs.getByRole("tab", { name }).click();
  await expect(page.getByRole("region", { name })).toContainText(
    `${MEMBER}/${name} no longer exists`,
  );
  await page.getByRole("button", { name: `Close ${name}` }).click();
  const label = await tabs.getByRole("tab").nth(session.index).getAttribute("aria-label");
  await page.getByRole("button", { name: `Close ${label}` }).click();
});

test("the tool bar opens and closes the panel", async ({ page }) => {
  await page.goto("/");
  await openTesting(page);

  await pickTool(page, "Files");
  await expect(panel(page, "Files")).toBeVisible();
  await pickTool(page, "Files");
  await expect(panel(page, "Files")).toHaveCount(0);
});
