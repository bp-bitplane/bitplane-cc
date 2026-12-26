# @bitplane/ui

cc's design system: tokens for the dark and light themes, the accent derivation, primitives and cc patterns. It is built on shadcn/ui, Base UI and Tailwind: the components are copied from shadcn/ui, and we own and restyle the source. It is consumed as TypeScript source, with no build step.

## Use it

```css
@import "tailwindcss";
@import "@bitplane/ui/theme.css";
```

`theme.css` registers its own `@source`, so the consuming app doesn't need to point Tailwind at this package.

- **Theme:** set `data-theme="dark"` or `data-theme="light"` on `<html>`. With neither set, the theme is dark. Any element can carry `data-theme` to scope a theme.
- **Accent:** `applyAccent(hex)` from `@bitplane/ui/accent` sets both themes' `--custom-primary-*` overrides. The default accent clears them, so the hand-tuned values apply.

## What it exports

- **`@bitplane/ui`:** primitives copied from shadcn/ui (Base UI flavour) and restyled to cc's density: Button and IconButton, Input, Checkbox, RadioGroup, Tabs, Dialog, Popover, Tooltip, Badge, Alert, Collapsible, ScrollArea, MessageScroller, Trace, Separator, Kbd, Table, Resizable and ContextMenu. Also the menu definition: `MenuEntry`, `ContextMenuEntries` and `MenuPanel`.
- **`@bitplane/ui/patterns`:** cc's own presentational pieces, named as in `GLOSSARY.md`:
  - KindIcon and `agentKindName`
  - SessionSlot and AgentStateBadge
  - Tab (session or file) and TabBar
  - PlaneRow and PlaneBadges
  - ToolBar and PanelHeader
  - EmptyState and Banner
  - DaemonCard
  - EnvTable, EnvTableRow and EffectLines
  - CommandPalette
  - AdjutantPane, Composer (with its skill menu and highlighting), Choice, ContextMeter, ComposerSettings, RunningAgents, QueuedMessages, and the conversation's UserMessage, AgentTurn, Steps, ToolStep, SubAgentStep, Thinking, TurnStopped, OlderMessages and ChangedFiles
  - Prose, which styles rendered Markdown in a conversation or a document, with its CodeBlock, Callout, FrontMatter and ImageChip; DocumentPane, the scrolling page a Markdown file is shown on
  - the shared `Tone` type

They take props and never read stores or IPC.

A context menu is defined once as `MenuEntry[]`. cc renders the plane menu natively inside Tauri. `ContextMenuEntries` renders the same entries anywhere else, and `MenuPanel` renders them for hosts that position the menu themselves, such as the Files tool.

New shadcn components are added with `pnpm dlx shadcn add <name>` from this directory, then restyled to the tokens and density below.

## Screens

The Screens stories draw every cc screen and state (main area, hosts, sessions, the Adjutant tab, file tabs, banners, tool panel and context menus, dialogs, Settings) in a 1280×800 frame (`src/screens/shell.tsx`) that dialogs portal into through `PortalContainer`. The terminal, diff, file tree and Markdown views are static stand-ins in `src/screens/stand-ins/`. `@bitplane/ui/screens` exports the frame and the stand-ins that `website/` draws cc with.

## Token rules

- Names follow shadcn/ui: `background`, `foreground`, `card`, `popover`, `accent` (the hover surface), `primary` (the brand colour), `destructive`, `border`, `input`, `ring`.
- cc adds:
  - `sidebar`, `panel` (an alias of `sidebar` for dialogs and the tool panel) and `faint-foreground`;
  - `primary-hover`, `primary-soft` and `primary-text`;
  - `warning`, `success` and `info`, each with `-bg` and `-border`;
  - `overlay`, `shadow` and `brand-claude`;
  - `host-1` to `host-6`, the colours that tie a plane to its host;
  - `terminal-*`.
- Type is `text-xs` 11px, `text-sm` 12px, `text-base` 13px and `text-lg` 15px, plus `text-xl` 18px and `text-2xl` 24px for headings in Prose only; Tailwind's other sizes are removed.
- Radius is `rounded-sm` 3px (inputs, selects and other text fields), `rounded-md` 6px (the default), `rounded-lg` 10px and `rounded-full`.
- Padding, margin and gaps use Tailwind's 2px and 4px steps: 0.5, 1, 1.5, 2, 3 and 4, plus 6, 8 and 10 for layout. Controls are `h-6` or `h-7`, and list rows may be `h-8`.
- Shadows are `shadow-sm`, `shadow-md` (popovers and menus) and `shadow-lg` (dialogs). The busy agent badge uses `animate-agent-pulse`.
- `src/theme.test.ts` checks the text/background pairs components use for WCAG AA in both themes; `faint-foreground` (hints, disabled) is held to the dark theme's existing 2.8:1.

## Scripts

```sh
pnpm --filter @bitplane/ui storybook   # component and token docs on :6006, and cc's own stories
pnpm --filter @bitplane/ui test        # contrast and accent tests
```
