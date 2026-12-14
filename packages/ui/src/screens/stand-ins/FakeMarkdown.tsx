/** Stands in for the react-markdown File tab view. */
export function FakeMarkdown() {
  return (
    <article className="min-h-0 max-w-180 flex-1 overflow-hidden px-8 py-6 text-base leading-6 select-text">
      <h1 className="mt-0 mb-3 text-lg font-bold">@bitplane/ui</h1>
      <p className="mb-3">
        cc's design system: tokens for the dark and light themes, the accent derivation, primitives
        and cc patterns.
      </p>
      <h2 className="mt-4 mb-2 border-b pb-1 text-base font-bold">Use it</h2>
      <pre className="mb-3 rounded-md border bg-sidebar p-3 font-mono text-sm">
        {'@import "tailwindcss";\n@import "@bitplane/ui/theme.css";'}
      </pre>
      <ul className="mb-3 list-disc pl-6">
        <li>
          <b>Theme:</b> set{" "}
          <code className="rounded-sm bg-accent px-1 font-mono text-sm">data-theme</code> on{" "}
          <code className="rounded-sm bg-accent px-1 font-mono text-sm">&lt;html&gt;</code>.
        </li>
        <li>
          <b>Accent:</b>{" "}
          <code className="rounded-sm bg-accent px-1 font-mono text-sm">applyAccent(hex)</code> sets
          both themes' overrides.
        </li>
      </ul>
    </article>
  );
}
