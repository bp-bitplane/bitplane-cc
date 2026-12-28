# @bitplane/cc

cc's app: the whole client in TypeScript, speaking the gateway's WebSocket directly. It is built on `@bitplane/ui` and never imports Tauri. The desktop app (`apps/cc`) and the browser entry here both run it. So far it lists each host's planes and sessions, starts sessions from the Launcher, shows each session's terminal, and edits the settings of cc and of each host in Settings.

## Backend and frontend

The package exports two halves, which `src/browser/main.tsx` wires together for the browser and `apps/cc/src/main.ts` for the desktop:

- `@bitplane/cc/backend`: `startBackend(platform)` starts the connections and cc's state as Effect services, without React. The platform gives it the gateway to connect to (`GatewayEndpoint`) and cc's settings file (`CcSettingsFile`).
- `@bitplane/cc/frontend`: `startFrontend(backend, { root, openLinkExternally, … })` renders the UI on a running backend. The UI state (selection, tabs, panel sizes) is the frontend's own.

Another client can use the backend with its own UI. `src/layers.test.ts` keeps the backend free of React and of cc's UI.

## Run it in a browser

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

The gateway runs in its own compose project (`bitplane-cc-web`) with its own home volume, so it never touches `~/.bitplane`, cc's gateway on 7420 or the gateway dev container on 7421. It allows only the desktop app and the Vite dev and preview origins (`dev/compose.yaml`); a page served from anywhere else is refused.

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

The session tests type commands into real shells on the gateway's `local` host and read the terminal's rendered rows. The tool panel test writes a file into `testing`'s member from a terminal, expects Source control and Files to pick it up from their watches, and removes it. The file tab test opens the member's README and a new file as file tabs, changes the README from a terminal and expects its tab to show the diff, pins a tab, reloads, and puts the README back. The settings tests save settings and an icon for `local`, and restart its daemon to bring a change into effect; each puts `local`'s settings and icon back afterwards, restarting the daemon again if that leaves a change pending. Tests close the sessions they open, and run one at a time because they share `testing`'s tabs. Planes they create take an `e2e-<timestamp>` id: the protocol can't delete a plane, so recreate the container (`gateway:down`, then `docker volume rm bitplane-cc-web_home`) to reset.
