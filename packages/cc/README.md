# @bitplane/cc

cc as a browser app: the whole client in TypeScript, speaking the gateway's WebSocket directly. It is built on `@bitplane/ui` and never imports Tauri. So far it lists each host's planes and sessions, and starts sessions from the Launcher.

## Run it

Needs Docker, and ghostty vendored once in the sibling sessiond checkout (`bitplane-sessiond/scripts/vendor-ghostty.sh`); see `bitplane-gateway/dev/docker/README.md`.

```zsh
setopt interactivecomments
# build and start this app's own gateway in Docker, on 127.0.0.1:7422
pnpm web:gateway
# make the `testing` plane and the `sample` project in it, from a sample repo; safe to run again
pnpm --filter @bitplane/cc gateway:seed
# serve the app on http://localhost:5173
pnpm web
```

The gateway runs in its own compose project (`bitplane-cc-web`) with its own home volume, so it never touches `~/.bitplane`, cc's gateway on 7420 or the gateway dev container on 7421. It allows only the Vite dev and preview origins (`dev/compose.yaml`); a page served from anywhere else is refused.

- `VITE_GATEWAY_URL` points the app at another gateway, which must allow its origin (`BPG_ALLOWED_ORIGINS`).
- `pnpm --filter @bitplane/cc gateway:logs` follows the gateway's log; `gateway:down` stops it, keeping its volume.

## End-to-end tests

Playwright drives the app in Chromium against the Docker gateway above, serving it with `pnpm dev` unless a dev server already runs. The tests need the gateway up and seeded; they never start Docker.

```zsh
setopt interactivecomments
# once: download the Chromium Playwright drives
pnpm --filter @bitplane/cc exec playwright install chromium
# run the tests in e2e/
pnpm --filter @bitplane/cc e2e
# or step through them in Playwright's UI
pnpm --filter @bitplane/cc e2e:ui
```

Tests close the sessions they open. Planes they create take an `e2e-<timestamp>` id: the protocol can't delete a plane, so recreate the container (`gateway:down`, then `docker volume rm bitplane-cc-web_home`) to reset.

## The hello exchange

"Say hello to the gateway" runs `src/hello/gatewayHello.ts`: it opens `/ws` and exchanges `gateway.hello` with plain `WebSocket` code, no Effect, and the page lists every message. A refused origin shows only as a close before the socket opened: browsers hide the HTTP 403 from JavaScript.
