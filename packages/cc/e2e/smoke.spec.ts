import { expect, test } from "@playwright/test";

test("connects and lists the testing plane", async ({ page }) => {
  await page.goto("/");

  const local = page.getByRole("region", { name: "local" });
  await expect(local.getByText("testing", { exact: true })).toBeVisible();
});

test("shows the selected plane, and keeps it selected across a reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Select a plane" })).toBeVisible();

  await page.getByRole("region", { name: "local" }).getByText("testing", { exact: true }).click();
  // Without sessions the plane offers one; with them, its tabs' placeholder shows.
  const plane = page.getByRole("heading", { name: /^(No sessions in )?testing$/ });
  await expect(plane).toBeVisible();

  await page.reload();
  await expect(plane).toBeVisible();
});
