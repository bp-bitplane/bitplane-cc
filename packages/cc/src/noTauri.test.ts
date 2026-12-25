import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const packageDir = join(import.meta.dirname, "..");

it("never depends on Tauri, so it runs in a plain browser", () => {
  const offenders = ["package.json", ...sources("src")].filter((file) =>
    readFileSync(join(packageDir, file), "utf8").includes("@tauri-apps/"),
  );

  expect(offenders).toEqual([]);
});

function sources(dir: string): string[] {
  return readdirSync(join(packageDir, dir), { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|tsx|js|html)$/.test(file) && !file.endsWith("noTauri.test.ts"))
    .map((file) => join(dir, file));
}
