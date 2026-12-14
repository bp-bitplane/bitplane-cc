import { test as base, type Page } from "@playwright/test";
import { type Action, detectPlatform, KEYMAP } from "../src/keymap";

type Handler = (args: Record<string, unknown>) => unknown;
export type Handlers = Record<string, Handler>;

/** What cc's backend answers; for now IPC mocked in Node, later a real backend. */
export interface Backend {
  /** Answer these commands; anything unanswered resolves to null. Later calls override. */
  on(handlers: Handlers): void;
  emit(event: string, payload: unknown): Promise<void>;
}

export const test = base.extend<{ backend: Backend }>({
  backend: async ({ page }, use) => {
    const handlers: Handlers = {};
    await page.exposeFunction(
      "__ccIpc",
      async (cmd: string, args: Record<string, unknown>) => (await handlers[cmd]?.(args)) ?? null,
    );
    await use({
      on: (more) => Object.assign(handlers, more),
      emit: (event, payload) =>
        page.evaluate(([e, p]) => window.__ccEmit(e as string, p), [event, payload] as const),
    });
  },
});

export { expect } from "@playwright/test";

export async function openApp(page: Page): Promise<void> {
  await page.goto("/e2e/app.html");
}

/** Press the app shortcut for `action` as this browser's platform binds it. */
export async function press(page: Page, action: Action): Promise<void> {
  const platform = detectPlatform(await page.evaluate(() => navigator.platform));
  const combo = KEYMAP[platform].find((s) => s.action === action)?.combos[0];
  if (!combo) throw new Error(`no ${platform} shortcut for ${action}`);
  await page.keyboard.press(combo.replace("Ctrl", "Control"));
}

export async function selectPlane(page: Page, name: string): Promise<void> {
  await page
    .getByRole("navigation", { name: "Planes" })
    .getByRole("button", { name, exact: true })
    .click();
}
