/** Markdown files as react-markdown with remark-gfm renders them. */
import type { ReactNode } from "react";
import { FrontMatter, ImageChip } from "../../patterns";
import { FakeCode } from "./FakeCode";

export function ReadmeDocument() {
  return (
    <>
      <h1>@bitplane/ui</h1>
      <p>
        cc's design system: tokens for the dark and light themes, the accent derivation, primitives
        and cc patterns. <a href="#adr">ADR 0037</a> records why it is built on shadcn/ui, Base UI
        and Tailwind.
      </p>
      <h2>Use it</h2>
      <FakeCode lang="css">
        {'@import "tailwindcss";\n@import "@bitplane/ui/theme.css"; /* after Tailwind */'}
      </FakeCode>
      <p>
        <code>theme.css</code> registers its own <code>@source</code>, so the consuming app doesn't
        need to point Tailwind at this package.
      </p>
      <ul>
        <li>
          <strong>Theme:</strong> set <code>data-theme="dark"</code> or{" "}
          <code>data-theme="light"</code> on <code>&lt;html&gt;</code>. With neither set, the theme
          is dark.
        </li>
        <li>
          <strong>Accent:</strong> <code>applyAccent(hex)</code> sets both themes' overrides.
        </li>
      </ul>
      <h2>Token rules</h2>
      <p>Names follow shadcn/ui. The type scale is cc's own:</p>
      <table>
        <thead>
          <tr>
            <th>Class</th>
            <th>Size</th>
            <th>Used for</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>text-sm</code>
            </td>
            <td>12px</td>
            <td>Code, paths and secondary rows</td>
          </tr>
          <tr>
            <td>
              <code>text-base</code>
            </td>
            <td>13px</td>
            <td>The interface</td>
          </tr>
          <tr>
            <td>
              <code>text-lg</code>
            </td>
            <td>15px</td>
            <td>Titles and prose</td>
          </tr>
        </tbody>
      </table>
      <h2>Scripts</h2>
      <FakeCode lang="sh">
        {
          "# component and token docs on :6006\npnpm --filter @bitplane/ui storybook\n\n# contrast and accent tests\npnpm --filter @bitplane/ui test"
        }
      </FakeCode>
    </>
  );
}

export function PlanDocument() {
  return (
    <>
      <FrontMatter
        entries={[
          ["status", "approved"],
          ["iteration", "2"],
          ["supersedes", "jittered-reconnect-iteration-1.md"],
        ]}
      />
      <h1>Jittered reconnect</h1>
      <p>
        Hosts that drop together retry together. Spread the retries out, and let a loop be stopped
        when its host is removed.
      </p>
      <h2>Steps</h2>
      <ul className="contains-task-list">
        <TaskItem done>
          Add jitter to <code>backoff</code>
        </TaskItem>
        <TaskItem done>
          Pass an <code>AbortSignal</code> through <code>reconnect</code>
          <ul className="contains-task-list">
            <TaskItem done>abort it when the host is removed</TaskItem>
            <TaskItem>abort it when cc quits</TaskItem>
          </ul>
        </TaskItem>
        <TaskItem>Show the next retry in the host's banner</TaskItem>
      </ul>
      <h2>Backoff</h2>
      <FakeCode lang="ts">{BACKOFF}</FakeCode>
      <blockquote>
        <p>A retry never waits longer than 30 seconds, jitter included.</p>
      </blockquote>
      <p>
        The banner's states are in <ImageChip src="docs/img/banner.png" alt="Banner states" />
      </p>
    </>
  );
}

export function AdrDocument({ changed = false }: { changed?: boolean }) {
  return (
    <>
      <h1>Pierre diffs for file tabs</h1>
      <p>
        File tabs render diffs and plain files with <code>@pierre/diffs</code>. It takes a raw
        git-style patch, which the daemon already returns.
      </p>
      <h2>Consequences</h2>
      <ul>
        <li>Diffs and plain files share one highlighter.</li>
        <li>
          {changed
            ? "Markdown code blocks use the same highlighter, so they match the source view."
            : "Markdown files show as source only."}
        </li>
      </ul>
      {changed && (
        <>
          <h3>Loading</h3>
          <p>The library loads with the first file tab, not with the window.</p>
        </>
      )}
    </>
  );
}

export function TaskItem({ done = false, children }: { done?: boolean; children: ReactNode }) {
  return (
    <li className="task-list-item">
      <input
        type="checkbox"
        aria-label={done ? "Done" : "To do"}
        disabled
        checked={done}
        readOnly
      />{" "}
      {children}
    </li>
  );
}

export const BACKOFF = `// Waits between half of the ceiling and all of it.
export function backoff(attempt: number, random = Math.random): number {
  const ceiling = Math.min(30_000, 500 * 2 ** attempt);
  return ceiling / 2 + random() * (ceiling / 2);
}`;
