import { expect, test } from "@playwright/test";

test("connects and lists the testing plane", async ({ page }) => {
  await page.goto("/");

  const local = page.getByRole("region", { name: "local" });
  await expect(local.getByText("testing", { exact: true })).toBeVisible();
});
