# bitplane-cc (bitplane Command Center)

Desktop app for working with bitplane planes: a sidebar of planes and tabbed terminal sessions rooted in each plane.

## Layout

- `packages/cc`: the app, in TypeScript. It exports a backend (`startBackend`) and a frontend (`startFrontend`), never imports Tauri, and also runs in a browser (`pnpm web`); see its README.
- `packages/ui`: the component library, with its Storybook.
- `apps/cc`: the desktop app. `src/main.ts` starts the two halves of `packages/cc`; the Rust in `src-tauri` only starts the bundled gateway, reads and edits cc's settings file, and sets up the window. Anything else belongs in `packages/cc`.
- `website`: cc.bitplane.cloud.

## Agent skills

### Domain docs

`GLOSSARY.md` at the repo root holds cc's own terms; the shared ones are in `bitplane-protocol`. See `docs/agents/domain.md`.

## The bundled gateway

cc ships `bpg-server` as its only Tauri sidecar (`bundle.externalBin`); the gateway embeds the `bitplane-sessiond` it runs on the local host. Every daemon connection goes through a gateway, which the webview connects to itself: cc starts its own on demand on `127.0.0.1:7420` and reaches this machine as the gateway's `local` host. `BITPLANE_CC_GATEWAY` names another gateway to use instead. `scripts/build-sidecar.sh` (`pnpm sidecar`) builds it into `apps/cc/src-tauri/binaries/` at the gateway rev in `apps/cc/src-tauri/gateway.rev` (with the sessiond rev that gateway pins). `dev`, `build`, `lint`, `test` and `dmg` run it first, because Tauri's build script fails without the binary.

To build it from sibling checkouts instead, create the gitignored `.cargo/config.toml` at the repo root:

```toml
[patch."https://github.com/bp-bitplane/bitplane-sessiond"]
bitplane-sessiond = { path = "../bitplane-sessiond/crates/bitplane-sessiond" }

[patch."https://github.com/bp-bitplane/bitplane-protocol"]
bitplane-protocol = { path = "../bitplane-protocol/crates/bitplane-protocol" }
```

`build-sidecar.sh` then builds the gateway from `../bitplane-gateway` and its daemon from `../bitplane-sessiond`. The patch rewrites `Cargo.lock`; never commit that version.

To try the desktop app without touching the gateway on 7420, point it at the Docker gateway of `packages/cc`: `BITPLANE_CC_GATEWAY=http://127.0.0.1:7422 pnpm dev`.

## Building

Only the sidecar needs Zig 0.15.2 on `PATH` and, on macOS, an SDK older than 26.4 (see sessiond's `docs/build.md`), because the daemon links libghostty-vt. cc's own crate builds with plain cargo once `pnpm sidecar` has run.
