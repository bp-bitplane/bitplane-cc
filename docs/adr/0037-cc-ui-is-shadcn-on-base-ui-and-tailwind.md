---
status: accepted
date: 2026-12-13
---

# cc's UI is shadcn/ui on Base UI and Tailwind, in the @bitplane/ui package

cc's components, tokens and themes live in `packages/ui` (`@bitplane/ui`), a private workspace package that the app consumes as TypeScript source, the same way `@bitplane/git-graph` is consumed. Its primitives are shadcn/ui components copied into the package and restyled to cc's compact density, on Base UI behaviour and Tailwind v4 styling. We own their source, so we take shadcn's layout, focus handling and Storybook coverage without a component library dependency that would push its look back onto us.

We chose Base UI over shadcn's default, Radix, to keep a single behaviour library. cmdk, the library behind shadcn's `Command`, uses Radix Dialog, so the palette and the Launcher use Base UI's `Autocomplete` inside our `Dialog`. Tailwind replaces CSS Modules: the app's `*.module.css` files go away screen by screen as it moves onto the package.

Tokens are CSS custom properties in `theme.css`, the single source for the app, Storybook, the @pierre libraries (through their CSS variables) and Ghostty (which reads the computed values). They use shadcn's names, so copied components work unchanged. Two of those names don't mean what cc's old CSS meant: cc's teal accent is `primary`, and `accent` is the hover surface. On top of shadcn's names, cc adds `sidebar`, `panel`, `faint-foreground`, `warning`/`success`/`info` (each with `-bg` and `-border`) and `terminal-*`.

The theme is `[data-theme="dark"|"light"]`, not shadcn's `.dark` class, and Tailwind's `dark:` variant follows it. A user accent is written as `--custom-primary-{dark,light}*` overrides that each theme block reads through `var()` fallbacks, so switching themes needs no JavaScript and the default accent keeps its hand-tuned values. The type and radius scales replace Tailwind's defaults, so an off-scale size fails to compile instead of drifting back in.

## Considered options

- **CSS Modules plus headless primitives:** the smallest migration, but it keeps cc's hand-rolled scales and gives up shadcn's ready-made components.
- **Tailwind only:** changes how styles are written but still leaves the focus traps, keyboard navigation and positioning hand-rolled.
- **shadcn on Radix:** the default, with the most examples, but it would have meant Radix and Base UI side by side once cmdk came in.
