import { expect, type Page, test } from "@playwright/test";

// The seeded `testing` plane's one member, a worktree of the sample repo.
const MEMBER = "repos/sample";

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
  await expect(page.getByRole("region", { name })).toContainText(
    "Showing files in tabs isn't available yet.",
  );

  await tabs.getByRole("tab").nth(session.index).click();
  await run(page, `rm ${MEMBER}/${name}`);
  await expect(untracked).toHaveCount(0);
  await pickTool(page, "Files");
  await expect(files.locator(`[data-item-path="${MEMBER}/${name}"]`)).toHaveCount(0);

  await page.reload();
  await expect(panel(page, "Files")).toBeVisible();
  await expect(page.getByRole("button", { name: "Files" })).toHaveAttribute("aria-pressed", "true");

  // The file tab lived in memory only; the session stays until it's closed.
  await openTesting(page);
  await expect(tabs.getByRole("tab", { name })).toHaveCount(0);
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

async function openTesting(page: Page) {
  await page
    .getByRole("navigation", { name: "Planes" })
    .getByRole("button", { name: /^testing(\s|$)/ })
    .first()
    .click();
}

async function pickTool(page: Page, tool: string) {
  await page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name: tool }).click();
}

function panel(page: Page, tool: string) {
  return page.getByRole("complementary", { name: tool });
}

// Opens a Terminal session in testing and waits for its prompt; returns its tab's index.
async function newTerminal(page: Page): Promise<{ index: number }> {
  const tabs = page.getByRole("tablist", { name: "Tabs in testing" });
  const before = (await tabs.isVisible()) ? await tabs.getByRole("tab").count() : 0;
  await page.getByRole("button", { name: "New session" }).first().click();
  await page.getByRole("option", { name: "Terminal" }).click();
  await expect(tabs.getByRole("tab").nth(before)).toHaveAttribute("aria-selected", "true");
  await expect(shownTerminal(page)).toContainText("$");
  return { index: before };
}

function shownTerminal(page: Page) {
  return page.locator('[data-session][aria-hidden="false"] .wterm');
}

async function run(page: Page, command: string) {
  await shownTerminal(page).click();
  await page.keyboard.type(command);
  await page.keyboard.press("Enter");
}
