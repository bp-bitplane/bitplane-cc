import type { Meta, StoryObj } from "@storybook/react-vite";
import { BACKOFF, TaskItem } from "../screens/stand-ins/documents";
import { FakeCode } from "../screens/stand-ins/FakeCode";
import { Callout, type CalloutKind, CodeBlock, FrontMatter, ImageChip, Prose } from "./prose";

const meta: Meta = { title: "Patterns/Prose" };
export default meta;

export const Document: StoryObj = {
  render: () => (
    <Prose variant="document" className="max-w-168">
      <Everything />
    </Prose>
  ),
};

export const Chat: StoryObj = {
  render: () => (
    <Prose className="max-w-168">
      <Everything />
    </Prose>
  ),
};

export const CodeBlocks: StoryObj = {
  name: "Code blocks",
  render: () => (
    <Prose className="max-w-168">
      <FakeCode lang="ts">{BACKOFF}</FakeCode>
      <CodeBlock onCopy={() => {}}>A block without a language stays plain</CodeBlock>
      <FakeCode lang="sh">
        {`pnpm vitest run src/hosts/reconnect.test.ts src/hosts/backoff.test.ts --repeat 50 --reporter verbose`}
      </FakeCode>
    </Prose>
  ),
};

export const Callouts: StoryObj = {
  render: () => (
    <Prose className="max-w-168">
      {CALLOUTS.map(([kind, text]) => (
        <Callout key={kind} kind={kind}>
          <p>{text}</p>
        </Callout>
      ))}
    </Prose>
  ),
};

export const Extras: StoryObj = {
  name: "Front matter and local images",
  render: () => (
    <Prose className="max-w-168">
      <FrontMatter
        entries={[
          ["name", "prototype"],
          ["description", "Build a throwaway prototype to answer a design question"],
        ]}
      />
      <p>
        With alt text <ImageChip src="docs/img/banner.png" alt="Banner states" /> and without{" "}
        <ImageChip src="docs/img/banner.png" />
      </p>
    </Prose>
  ),
};

function Everything() {
  return (
    <>
      <h1>Heading one</h1>
      <p>
        A paragraph with <strong>strong</strong>, <em>emphasis</em>, <del>deleted</del>,{" "}
        <a href="#tokens">the token rules</a>, <code>inline code</code> and a footnote
        <sup>
          <a href="#fn-1" id="fnref-1">
            1
          </a>
        </sup>
        . It runs long enough to wrap, so the measure and the line height can be judged as well.
      </p>
      <h2>
        Heading two with <code>code</code>
      </h2>
      <ul>
        <li>
          A list item
          <ul>
            <li>with a nested one</li>
          </ul>
        </li>
        <li>Another item</li>
      </ul>
      <ol>
        <li>
          <p>A loose item, whose text is a paragraph.</p>
          <FakeCode lang="sh">pnpm check</FakeCode>
        </li>
        <li>
          <p>The next one.</p>
        </li>
      </ol>
      <ul className="contains-task-list">
        <TaskItem done>Done</TaskItem>
        <TaskItem>To do</TaskItem>
      </ul>
      <h3>Heading three</h3>
      <blockquote>
        <p>A quote, with a second paragraph.</p>
        <p>This one.</p>
      </blockquote>
      <FakeCode lang="ts">{BACKOFF}</FakeCode>
      <h4>Heading four</h4>
      <table>
        <thead>
          <tr>
            <th>What restarted</th>
            <th>Sessions</th>
            <th style={{ textAlign: "right" }}>Tabs kept</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>cc only</td>
            <td>reattached, scrollback included</td>
            <td style={{ textAlign: "right" }}>0</td>
          </tr>
          <tr>
            <td>the session daemon</td>
            <td>restored with a fresh shell</td>
            <td style={{ textAlign: "right" }}>12</td>
          </tr>
        </tbody>
      </table>
      <Callout kind="warning">
        <p>
          <code>bp destroy</code> removes the worktrees too.
        </p>
      </Callout>
      <hr />
      <p>Text after a rule.</p>
      <section className="footnotes" data-footnotes>
        <h2 className="sr-only">Footnotes</h2>
        <ol>
          <li id="fn-1">
            <p>
              The footnote. <a href="#fnref-1">↩</a>
            </p>
          </li>
        </ol>
      </section>
    </>
  );
}

const CALLOUTS: [CalloutKind, string][] = [
  ["note", "File tabs aren't kept when only cc restarts."],
  ["tip", "Hold ⌘ to see each tab's number."],
  ["important", "Commit before you move a plane to another host."],
  ["warning", "Removing a member deletes its local branch."],
  ["caution", "Destroying a plane can't be undone."],
];
