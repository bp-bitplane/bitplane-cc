import { expect, test } from "@playwright/test";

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
  await expect(page.getByText("The terminal isn't available in the browser yet.")).toBeVisible();

  await tab.dblclick();
  const field = page.getByRole("textbox", { name: /^Rename / });
  await field.fill("e2e-renamed");
  await field.press("Enter");
  const renamed = tabs.getByRole("tab", { name: `${before + 1} · e2e-renamed` });
  await expect(renamed).toBeVisible();

  await page.getByRole("button", { name: `Close ${before + 1} · e2e-renamed` }).click();
  await expect(renamed).toHaveCount(0);
});
