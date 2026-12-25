#!/usr/bin/env bash
# pnpm --filter @bitplane/cc gateway:seed
# Makes the `testing` plane in the gateway container, from a local sample repo,
# so the browser cc has a plane to open sessions in, and registers the repo as
# the `sample` project to create planes from. Running it again does nothing.
set -euo pipefail

docker compose -f "$(dirname "$0")/compose.yaml" exec -T -u dev gateway bash -s <<'SH'
set -euo pipefail
repo=~/repos/sample
if [ ! -d "$repo/.git" ]; then
  git init --quiet --initial-branch=main "$repo"
  echo "# sample" > "$repo/README.md"
  git -C "$repo" add README.md
  git -C "$repo" -c user.name=dev -c user.email=dev@localhost commit --quiet -m "Start the sample"
fi
if [ ! -d ~/planes/testing ]; then
  bp create "$repo" --id testing --branch testing
fi
if ! bp project list --json | grep -q '"project":"sample"'; then
  bp project add "file://$repo" --name sample
fi
bp list
SH
