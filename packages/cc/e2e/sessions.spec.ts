import { expect, type Page, test } from "@playwright/test";

test("opens a terminal in testing, renames it and closes it", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Planes" })
    .getByRole("button", { name: /^testing(\s|$)/ })
    .first()
    .click();
  const tabs = page.getByRole("tablist", { name: "Tabs in testing" });
  await expect(
    page.getByRole("heading", { name: "No sessions in testing" }).or(tabs),
  ).toBeVisible();
  const before = (await tabs.isVisible()) ? await tabs.getByRole("tab").count() : 0;

  await page.getByRole("button", { name: "New session" }).first().click();
  await page.getByRole("option", { name: "Terminal" }).click();

  // The new session's tab is the last one, and active.
  const tab = tabs.getByRole("tab").nth(before);
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(shownTerminal(page)).toContainText("$");

  await tab.dblclick();
  const field = page.getByRole("textbox", { name: /^Rename / });
  await field.fill("e2e-renamed");
  await field.press("Enter");
  const renamed = tabs.getByRole("tab", { name: `${before + 1} · e2e-renamed` });
  await expect(renamed).toBeVisible();

  await page.getByRole("button", { name: `Close ${before + 1} · e2e-renamed` }).click();
  await expect(renamed).toHaveCount(0);
});

test("a terminal runs commands, and keeps its screen while another tab shows", async ({ page }) => {
  await page.goto("/");
  await openTesting(page);
  const tabs = page.getByRole("tablist", { name: "Tabs in testing" });

  const first = await newTerminal(page);
  const terminal = shownTerminal(page);
  await run(page, "pwd");
  await expect(terminal).toContainText("/home/dev/planes/testing");
  const token = `bp-${Date.now()}-ok`;
  await run(page, `echo ${token}`);
  await expect(terminal.getByText(token)).toHaveCount(2);
  await run(page, "for i in 1 2 3; do echo line$i; done");
  for (const line of ["line1", "line2", "line3"]) {
    await expect(
      terminal.locator(".term-row", { hasText: new RegExp(`^${line}\\s*$`) }),
    ).toHaveCount(1);
  }

  const second = await newTerminal(page);
  await run(page, "echo second-tab");
  await expect(shownTerminal(page)).toContainText("second-tab");
  await expect(shownTerminal(page)).not.toContainText(token);

  await tabs.getByRole("tab").nth(first.index).click();
  await expect(shownTerminal(page)).toContainText(token);
  await expect(shownTerminal(page)).toContainText("line3");

  await closeTab(page, second.index);
  await expect(page.locator(`[data-session="${second.key}"]`)).toHaveCount(0);
  await closeTab(page, first.index);
  await expect(page.locator(`[data-session="${first.key}"]`)).toHaveCount(0);
});

async function openTesting(page: Page) {
  await page
    .getByRole("navigation", { name: "Planes" })
    .getByRole("button", { name: /^testing(\s|$)/ })
    .first()
    .click();
}

// Opens a Terminal session in the selected plane and waits for its prompt; returns its tab's
// index and its terminal's key.
async function newTerminal(page: Page): Promise<{ index: number; key: string }> {
  const tabs = page.getByRole("tablist", { name: "Tabs in testing" });
  const before = (await tabs.isVisible()) ? await tabs.getByRole("tab").count() : 0;
  await page.getByRole("button", { name: "New session" }).first().click();
  await page.getByRole("option", { name: "Terminal" }).click();
  await expect(tabs.getByRole("tab").nth(before)).toHaveAttribute("aria-selected", "true");
  await expect(shownTerminal(page)).toContainText("$");
  const key = await page
    .locator('[data-session][aria-hidden="false"]')
    .getAttribute("data-session");
  return { index: before, key: key ?? "" };
}

// The terminal of the tab that shows.
function shownTerminal(page: Page) {
  return page.locator('[data-session][aria-hidden="false"] .wterm');
}

async function run(page: Page, command: string) {
  await shownTerminal(page).click();
  await page.keyboard.type(command);
  await page.keyboard.press("Enter");
}

async function closeTab(page: Page, index: number) {
  const tabs = page.getByRole("tablist", { name: "Tabs in testing" });
  const label = await tabs.getByRole("tab").nth(index).getAttribute("aria-label");
  await page.getByRole("button", { name: `Close ${label}` }).click();
}
