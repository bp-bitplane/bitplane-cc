# bitplane Command Center

A desktop app for working with bitplane planes: a sidebar of planes and tabbed terminal sessions rooted in each plane. Built with Tauri 2, React and wterm (Ghostty core).

Vocabulary lives in [`GLOSSARY.md`](GLOSSARY.md).

## Requirements

- macOS, or Linux x64/arm64 with WebKitGTK
- `bp` 0.1.0 or newer on your login shell's `PATH`
- Node 26 (`.nvmrc`), pnpm 12, and the Rust toolchain pinned in `rust-toolchain.toml`

## Sessions and agents

Sessions run in the bundled session daemon, `bitplane-sessiond`: quitting cc leaves them running, and the next launch reattaches every tab, scrollback included. An agent terminal runs a coding agent itself instead of a shell; a Claude terminal is the agent terminal that runs Claude Code. Its tab shows the agent's state (idle, busy, waiting, resuming, exited), with nothing installed in `~/.claude/settings.json`. When Claude Code exits, the tab stays, and **Resume** continues the conversation. When the daemon itself restarts, regular tabs come back with fresh shells and running agent terminals resume their conversations. "+" and ⌘T (or ⌘N) open the launcher, which starts a terminal, a Claude terminal, or an agent session of this plane whose tab is gone; an empty plane opens it by itself. Each tab shows its kind as an icon with the agent's state as a badge; holding ⌘ shows the tab numbers instead. The palette (⌘P) also resumes agent sessions of other planes.

If a tab says Claude Code's hooks are blocked, its settings set `disableAllHooks` or `allowManagedHooksOnly`; the agent's state then lags a few seconds.

## Development

```sh
pnpm install
pnpm dev     # run the app
pnpm check   # typecheck, lint, format check, all tests: the gate before committing
```

The app itself is [`packages/cc`](packages/cc/README.md), which also runs in a browser; [`apps/cc`](apps/cc) is the Tauri shell around it. Building the bundled gateway also needs Zig 0.15.2; see [`AGENTS.md`](AGENTS.md).

The website (`cc.bitplane.cloud`) is in [`website/`](website/README.md).

## Troubleshooting

- **Blank window on Linux (some NVIDIA setups):** start the app with `WEBKIT_DISABLE_DMABUF_RENDERER=1`. The app doesn't set it itself.
- **bp not found:** the app looks for `bp` on the `PATH` your login shell sets up (`$SHELL -l -i`), not on the GUI's `PATH`.
