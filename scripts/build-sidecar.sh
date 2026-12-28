#!/bin/sh
# Builds the bundled bpg-server for this host into apps/cc/src-tauri/binaries, with
# the bitplane-sessiond it embeds for the local host. Uses ../bitplane-gateway
# and ../bitplane-sessiond when the local [patch] in .cargo/config.toml points
# at sibling checkouts, else the gateway at the rev in apps/cc/src-tauri/gateway.rev
# and the sessiond rev that one pins. The daemon is also left in
# apps/cc/src-tauri/target/sidecar for the integration tests.
set -eu
cd "$(dirname "$0")/.."

triple="$(rustc -vV | sed -n 's/^host: //p')"
out="apps/cc/src-tauri/binaries/bpg-server-$triple"
daemon_copy=apps/cc/src-tauri/target/sidecar/bitplane-sessiond
rev="$(cat apps/cc/src-tauri/gateway.rev)"
locked=--locked

if grep -qs 'bitplane-sessiond = { path' .cargo/config.toml; then
	stamp=local
	src="$(cd ../bitplane-gateway && pwd)"
	SESSIOND_SRC=local
	export SESSIOND_SRC
	locked=
elif [ "$(cat "$out.rev" 2>/dev/null)" != "$rev" ] || [ ! -x "$out" ] || [ ! -x "$daemon_copy" ]; then
	stamp="$rev"
	src=apps/cc/src-tauri/target/gateway-src
	if [ "$(git -C "$src" rev-parse HEAD 2>/dev/null || true)" != "$rev" ]; then
		rm -rf "$src"
		mkdir -p "$src"
		git -C "$src" init --quiet
		git -C "$src" fetch --quiet --depth 1 https://github.com/bp-bitplane/bitplane-gateway.git "$rev"
		git -C "$src" -c advice.detachedHead=false checkout --quiet FETCH_HEAD
	fi
	src="$(cd "$src" && pwd)"
else
	exit 0
fi

daemon="$("$src/scripts/build-daemon.sh")"
(cd "$src" && BPG_DAEMON="$daemon" cargo build --quiet $locked --release --bin bpg-server) >&2

mkdir -p apps/cc/src-tauri/binaries "$(dirname "$daemon_copy")"
cp "$src/target/release/bpg-server" "$out"
cp "$daemon" "$daemon_copy"
echo "$stamp" >"$out.rev"
