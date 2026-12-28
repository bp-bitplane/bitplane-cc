import { disposeAllTerminals, terminalCore } from "./registry";

const { cores } = vi.hoisted(() => ({ cores: [] as { dispose: () => void }[] }));

vi.mock("@wterm/ghostty", () => ({
  GhosttyCore: {
    load: async () => {
      const core = { dispose: vi.fn() };
      cores.push(core);
      return core;
    },
  },
}));

it("frees every terminal, and starts afresh when one is shown again", async () => {
  const first = await terminalCore("box/s1");
  await terminalCore("box/s2");

  disposeAllTerminals();

  await vi.waitFor(() => {
    for (const core of cores) expect(core.dispose).toHaveBeenCalledOnce();
  });
  expect(cores).toHaveLength(2);
  expect(await terminalCore("box/s1")).not.toBe(first);
});
