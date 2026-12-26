import { expect, type Page } from "@playwright/test";

// The seeded `testing` plane's one member, a worktree of the sample repo.
export const MEMBER = "repos/sample";

export async function openTesting(page: Page) {
  await page
    .getByRole("navigation", { name: "Planes" })
    .getByRole("button", { name: /^testing(\s|$)/ })
    .first()
    .click();
}

export async function pickTool(page: Page, tool: string) {
  await page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name: tool }).click();
}

export function panel(page: Page, tool: string) {
  return page.getByRole("complementary", { name: tool });
}

// Opens a Terminal session in testing and waits for its prompt; returns its tab's index.
export async function newTerminal(page: Page): Promise<{ index: number }> {
  const tabs = page.getByRole("tablist", { name: "Tabs in testing" });
  const before = (await tabs.isVisible()) ? await tabs.getByRole("tab").count() : 0;
  await page.getByRole("button", { name: "New session" }).first().click();
  await page.getByRole("option", { name: "Terminal" }).click();
  await expect(tabs.getByRole("tab").nth(before)).toHaveAttribute("aria-selected", "true");
  await expect(shownTerminal(page)).toContainText("$");
  return { index: before };
}

export function shownTerminal(page: Page) {
  return page.locator('[data-session][aria-hidden="false"] .wterm');
}

export async function run(page: Page, command: string) {
  await shownTerminal(page).click();
  await page.keyboard.type(command);
  await page.keyboard.press("Enter");
}
