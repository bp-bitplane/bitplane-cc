import { expect, test } from "@playwright/test";
import { MEMBER, newTerminal, openTesting, panel, pickTool, run } from "./testing";

test("a file tab previews, follows its file, opens from Source control, pins, and comes back after a reload", async ({
  page,
}) => {
  const name = `e2e-${Date.now()}.txt`;
  await page.goto("/");
  await openTesting(page);
  const session = await newTerminal(page);
  // A run that failed may have left the README changed.
  await run(page, `git -C ${MEMBER} checkout README.md; echo hi > ${MEMBER}/${name}`);
  const tabs = page.getByRole("tablist", { name: "Tabs in testing" });
  const toSession = () => tabs.getByRole("tab").nth(session.index).click();

  await pickTool(page, "Files");
  const files = panel(page, "Files");
  const folder = files.locator(`[data-item-path="${MEMBER}/"]`);
  if ((await folder.getAttribute("aria-expanded")) !== "true") await folder.click();
  await files.locator(`[data-item-path="${MEMBER}/README.md"]`).click();

  // The seeded README opens as the plane's preview, rendered.
  const readme = tabs.getByRole("tab", { name: "README.md", exact: true });
  await expect(readme).toHaveAttribute("aria-selected", "true");
  const readmePane = page.getByRole("region", { name: "README.md", exact: true });
  await expect(readmePane.getByRole("heading", { name: "sample" })).toBeVisible();

  // Changed while it's on screen, it shows its diff with no refresh.
  await toSession();
  await run(page, `(sleep 2; echo '## more' >> ${MEMBER}/README.md) &`);
  await readme.click();
  await expect(readmePane.getByRole("heading", { name: "sample" })).toBeVisible();
  await expect(readmePane.getByRole("button", { name: "Unified" })).toBeVisible();
  await expect(readmePane).toContainText("## more");

  // Pinned, it stays when another file opens, from Source control or Files.
  await readme.dblclick();
  await pickTool(page, "Source control");
  const changes = panel(page, "Source control")
    .getByRole("region", { name: MEMBER })
    .getByRole("list", { name: "Changes" });
  await changes.getByTitle("README.md").click();
  const worktree = "README.md (Working Tree)";
  await expect(tabs.getByRole("tab", { name: worktree })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("region", { name: worktree })).toContainText("## more");
  await pickTool(page, "Files");
  await files.locator(`[data-item-path="${MEMBER}/${name}"]`).click();
  await expect(tabs.getByRole("tab", { name: worktree })).toHaveCount(0);
  const file = tabs.getByRole("tab", { name });
  await expect(file).toHaveAttribute("aria-selected", "true");
  await expect(readme).toBeVisible();

  await page.reload();
  await openTesting(page);
  await expect(file).toHaveAttribute("aria-selected", "true");
  await expect(readme).toBeVisible();

  await toSession();
  await run(page, `git -C ${MEMBER} checkout README.md && rm ${MEMBER}/${name}`);
  await file.click();
  await expect(page.getByRole("region", { name })).toContainText(
    `${MEMBER}/${name} no longer exists`,
  );

  await page.getByRole("button", { name: `Close ${name}` }).click();
  await page.getByRole("button", { name: "Close README.md", exact: true }).click();
  const label = await tabs.getByRole("tab").nth(session.index).getAttribute("aria-label");
  await page.getByRole("button", { name: `Close ${label}` }).click();
});
