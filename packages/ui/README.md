# @bitplane/ui

cc's design system: tokens for the dark and light themes, the accent derivation, and (in progress) primitives and cc patterns. It is consumed as TypeScript source, with no build step.

## Use it

```css
@import "tailwindcss";
@import "@bitplane/ui/theme.css";
```

`theme.css` registers its own `@source`, so the consuming app doesn't need to point Tailwind at this package.

- **Theme:** set `data-theme="dark"` or `data-theme="light"` on `<html>`. With neither set, the theme is dark. Any element can carry `data-theme` to scope a theme.
- **Accent:** `applyAccent(hex)` from `@bitplane/ui/accent` sets both themes' `--custom-primary-*` overrides. The default accent clears them, so the hand-tuned values apply.

## Token rules

- Names follow shadcn/ui: `background`, `foreground`, `card`, `popover`, `accent` (the hover surface), `primary` (the brand colour), `destructive`, `border`, `input`, `ring`.
- cc adds:
  - `sidebar` and `faint-foreground`;
  - `primary-hover`, `primary-soft` and `primary-text`;
  - `warning`, `success` and `info`, each with `-bg` and `-border`;
  - `overlay`, `shadow` and `brand-claude`;
  - `terminal-*`.
- Type is `text-xs` 11px, `text-sm` 12px, `text-base` 13px and `text-lg` 15px; Tailwind's other sizes are removed.
- Radius is `rounded-sm` 4px, `rounded-md` 6px (the default), `rounded-lg` 10px and `rounded-full`.
- Spacing uses Tailwind's 4px steps: 0.5, 1, 1.5, 2, 3 and 4. Controls are `h-6` or `h-7`.
- `src/theme.test.ts` checks the text/background pairs components use for WCAG AA in both themes; `faint-foreground` (hints, disabled) is held to the dark theme's existing 2.8:1.

## Scripts

```sh
pnpm --filter @bitplane/ui storybook   # component and token docs on :6006
pnpm --filter @bitplane/ui test        # contrast and accent tests
```
