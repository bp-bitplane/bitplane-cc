import { expect, test } from "@playwright/test";

test("connects and lists the testing plane", async ({ page }) => {
  await page.goto("/");

  const planes = page.getByRole("navigation", { name: "Planes" });
  await expect(planes.getByText("testing", { exact: true })).toBeVisible();
});

test("shows the selected plane, and keeps it selected across a reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Select a plane" })).toBeVisible();

  await page
    .getByRole("navigation", { name: "Planes" })
    .getByText("testing", { exact: true })
    .click();
  // Without sessions the plane offers one; with them, its tabs show.
  const plane = page
    .getByRole("heading", { name: "No sessions in testing" })
    .or(page.getByRole("tablist", { name: "Tabs in testing" }));
  await expect(plane).toBeVisible();

  await page.reload();
  await expect(plane).toBeVisible();
});

test("switches the Sidebar to Recent and back, across a reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Planes" })).toBeVisible();

  await page.getByRole("tab", { name: "Recent" }).click();
  await expect(page.getByRole("navigation", { name: "Recent sessions" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Recent" })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("tab", { name: "Planes" }).click();
  await expect(page.getByRole("navigation", { name: "Planes" })).toBeVisible();
});
