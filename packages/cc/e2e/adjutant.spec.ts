import { expect, type Page, test } from "@playwright/test";
import { newTerminal, openTesting } from "./testing";

// The gateway container's `claude` is dev/fake-claude.sh, which does what a message's first word says.

test("a conversation with approvals and a question, then closes", async ({ page }) => {
  await page.goto("/");
  await openTesting(page);
  const tab = await newAdjutantTab(page);

  await say(page, "Hello there");
  await expect(conversation(page).getByText("Hello from the fake Claude.")).toBeVisible();
  await expect(tab.locator).toHaveAccessibleName(/Hello there/);

  await say(page, "edit the readme");
  const approval = page.getByRole("group", { name: "Make this edit?" });
  await expect(conversation(page).getByText("+# example")).toBeVisible();
  await approval.getByRole("button", { name: "Allow this edit" }).click();
  await expect(conversation(page).getByText("The edit is made.")).toBeVisible();

  await say(page, "edit it again");
  await approval.press("Escape");
  await expect(conversation(page).getByText("Then I leave it.")).toBeVisible();
  await expect(conversation(page).getByText("denied", { exact: true })).toBeVisible();

  await say(page, "ask me");
  const question = page.getByRole("group", { name: "Which fruit?" });
  await question.getByRole("button", { name: "Apple" }).click();
  await question.getByRole("button", { name: "Plum" }).click();
  await question.getByRole("button", { name: "Answer", exact: true }).click();
  await expect(conversation(page).getByText(/You picked .*Apple.*Plum/)).toBeVisible();

  await tab.close();
});

test("the queue is sent after a turn, and comes back when the turn is stopped", async ({
  page,
}) => {
  await page.goto("/");
  await openTesting(page);
  const tab = await newAdjutantTab(page);
  const queued = page.getByRole("list", { name: "Queued messages" });

  await say(page, "slow one");
  await say(page, "Hello after it");
  await expect(queued.getByText("Hello after it")).toBeVisible();
  await expect(conversation(page).getByText("That took a while.")).toBeVisible();
  await expect(conversation(page).getByText("Hello from the fake Claude.")).toBeVisible();
  await expect(queued).toHaveCount(0);

  await say(page, "wait for me");
  await say(page, "Never sent");
  await expect(queued.getByText("Never sent")).toBeVisible();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(conversation(page).getByText(/^You stopped Claude/)).toBeVisible();
  await expect(message(page)).toHaveValue("Never sent");
  await expect(queued).toHaveCount(0);

  await message(page).fill("/clear");
  await message(page).press("Enter");
  await expect(page.getByRole("button", { name: "New Adjutant tab" })).toBeVisible();
  await expect(message(page)).toHaveValue("/clear");

  await tab.close();
});

test("a second client sees the conversation, and a reload brings it back", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await openTesting(page);
  const tab = await newAdjutantTab(page);
  await say(page, "edit the readme");
  await expect(page.getByRole("group", { name: "Make this edit?" })).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto("/");
  await openTesting(other);
  await tabs(other).getByRole("tab").nth(tab.index).click();
  await other.getByRole("button", { name: "Allow this edit" }).click();
  await expect(conversation(other).getByText("The edit is made.")).toBeVisible();
  // The first client's question is gone, and it has the same conversation.
  await expect(conversation(page).getByText("The edit is made.")).toBeVisible();
  await expect(message(page)).toBeVisible();
  await other.context().close();

  await page.reload();
  await expect(conversation(page).getByText("The edit is made.")).toBeVisible();
  await tab.close();
});

test("a queue goes on while another tab shows, and closing asks during a turn", async ({
  page,
}) => {
  await page.goto("/");
  await openTesting(page);
  const tab = await newAdjutantTab(page);
  await say(page, "slow one");
  await say(page, "wait after it");
  const terminal = await newTerminal(page);
  // The queued message starts a turn that only ends when it is stopped.
  await expect(tab.locator.getByLabel("busy")).toBeVisible();
  await page.waitForTimeout(4000);
  await expect(tab.locator.getByLabel("busy")).toBeVisible();

  await tab.close(false);
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(tab.locator).toBeVisible();
  await tab.locator.click();
  await expect(conversation(page).getByText("wait after it")).toBeVisible();
  await tab.close(false);
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await expect(tabs(page).getByRole("tab", { name: /slow one/ })).toHaveCount(0);

  // The terminal took the closed tab's place.
  const left = tabs(page)
    .getByRole("tab")
    .nth(terminal.index - 1);
  const label = await left.getAttribute("aria-label");
  await page.getByRole("button", { name: `Close ${label}` }).click();
  await expect(left).toHaveCount(0);
});

const tabs = (page: Page) => page.getByRole("tablist", { name: "Tabs in testing" });
const conversation = (page: Page) => page.getByRole("region", { name: "Conversation" });
const message = (page: Page) => page.getByRole("textbox", { name: "Message Claude" });

async function say(page: Page, text: string) {
  await message(page).fill(text);
  await message(page).press("Enter");
}

// Opens an Adjutant tab in testing, which becomes its last tab.
async function newAdjutantTab(page: Page) {
  // Until the sessions have loaded, there is neither.
  await expect(
    page.getByRole("heading", { name: "No sessions in testing" }).or(tabs(page)),
  ).toBeVisible();
  const index = (await tabs(page).isVisible()) ? await tabs(page).getByRole("tab").count() : 0;
  await page.getByRole("button", { name: "New session" }).first().click();
  await page.getByRole("option", { name: "Claude in an Adjutant tab" }).click();
  const locator = tabs(page).getByRole("tab").nth(index);
  await expect(locator).toHaveAttribute("aria-selected", "true");
  // Before the conversation has loaded, nothing can be sent.
  await expect(page.getByText("What should Claude do in this plane?")).toBeVisible();
  const close = async (gone = true) => {
    const label = await locator.getAttribute("aria-label");
    await page.getByRole("button", { name: `Close ${label}` }).click();
    if (gone) await expect(locator).toHaveCount(0);
  };
  return { index, locator, close };
}
