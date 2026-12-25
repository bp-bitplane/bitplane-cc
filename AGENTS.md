# bitplane-cc (bitplane Command Center)

Desktop app for working with bitplane planes: a sidebar of planes and tabbed terminal sessions rooted in each plane.

## Agent skills

### Issue tracker

GitHub issues across the `bp-bitplane` repos, collected on org Project #1; cross-cutting work goes in `bitplane-protocol`. See `docs/agents/issue-tracker.md`.

### Domain docs

`GLOSSARY.md` at the repo root holds cc's own terms; the shared ones are in `bitplane-protocol`. See `docs/agents/domain.md`.

## The bundled gateway

cc ships `bpg-server` as its only Tauri sidecar (`bundle.externalBin`); the gateway embeds the `bitplane-sessiond` it runs on the local host. Every daemon connection goes through a gateway: cc starts its own on demand on `127.0.0.1:7420` and reaches this machine as the gateway's `local` host. `scripts/build-sidecar.sh` (`pnpm sidecar`) builds it into `src-tauri/binaries/` at the gateway rev in `src-tauri/gateway.rev` (with the sessiond rev that gateway pins) and leaves the embedded daemon in `src-tauri/target/sidecar/` for the integration tests. `dev`, `build`, `lint`, `test` and `dmg` run it first, because Tauri's build script fails without the binary.

To build against sibling checkouts instead, create the gitignored `.cargo/config.toml` at the repo root:

```toml
[patch."https://github.com/bp-bitplane/bitplane-sessiond"]
bitplane-sessiond = { path = "../bitplane-sessiond/crates/bitplane-sessiond" }

[patch."https://github.com/bp-bitplane/bitplane-protocol"]
bitplane-protocol = { path = "../bitplane-protocol/crates/bitplane-protocol" }
```

`build-sidecar.sh` then builds the gateway from `../bitplane-gateway` and its daemon from `../bitplane-sessiond`. The patch rewrites `Cargo.lock`; never commit that version.

The integration tests run the bundled gateway per test (`tests/support`), with its home and runtime dir in a temp dir. A stand-in replaces the daemon it would start, so its `local` host bridges to the daemon the test serves in-process.

## bp's wire types

`src/ipc/bp-contract.ts` is bitplane-core's generated TypeScript for bp's JSON, vendored at the bitplane-cli rev in `src/ipc/bp-contract.rev`. Never edit it. `pnpm bp-contract <rev>` re-vendors it from a bitplane-cli checkout (`$BITPLANE_CLI`, default `../bitplane-cli`; `<rev>` defaults to its `HEAD`) and records the rev; `pnpm bp-contract --check` fails when the copy differs from that rev. A Rust type that is also a bp wire type joins `bp_contract!` in `src-tauri/src/ipc.rs` under bp's name, so `bindings.ts` imports it from the contract instead of copying it.

## Building

The daemon links libghostty-vt, and so does cc through the `bitplane-sessiond` lib (settings files, and the in-process daemons of the tests). Building it needs Zig 0.15.2 on `PATH` and sessiond's build environment (the vendored ghostty source and, on macOS, the SDK shim; see sessiond's `docs/build.md`). Run cargo through `scripts/build-env.sh` (`scripts/build-env.sh cargo test --manifest-path src-tauri/Cargo.toml`); the pnpm scripts already do. It uses `../bitplane-sessiond` when the patch above exists, else a checkout of the pinned rev in `src-tauri/target/sessiond-src`.
