import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const BACKEND = join(import.meta.dirname, "backend");

it("keeps the backend free of React and of cc's own UI, so another client can use it alone", () => {
  const offenders = readdirSync(BACKEND, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .flatMap((file) =>
      importsOf(readFileSync(join(BACKEND, file), "utf8"))
        .filter((from) => UI_IMPORT.test(from))
        .map((from) => `${file}: ${from}`),
    );

  expect(offenders).toEqual([]);
});

// React and its bindings, the component library except its plain accent helpers, or cc's frontend.
const UI_IMPORT =
  /^(react|@effect\/atom-react|@bitplane\/ui(?!\/accent$))|\/(frontend|browser)(\/|$)/;

const importsOf = (source: string) =>
  [...source.matchAll(/\b(?:from|import)\s*\(?\s*"([^"]+)"/g)].map(([, from]) => from ?? "");
