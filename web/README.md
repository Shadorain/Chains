# web/: the React app (R2 of the rewrite)

The Relyk Chains page rebuilt in React 19 and TypeScript, with Radix primitives for menus, popovers, dialogs and tabs,
styled by the classic `static/app.css` (copied into the build unchanged). It runs beside the classic page at `/next/`
until R3 makes it the page at `/`. Conventions and the list of surfaces still to port: [ARCHITECTURE.md](ARCHITECTURE.md).

Everything here is dev-time tooling except what ends up in `dist/`: three plain files (`index.html`, `app.js`,
`app.css`) with React, react-dom and the Radix packages bundled in. No CDN, no network calls but the page's own server.

## Set up

Bun 1.4 or later.

```sh
cd web
bun install
```

## Develop

The dev server serves the build at `/next/` and forwards everything else (the classic page at `/`, and `/api`) to a
running planner server, so the two pages share one origin, one plan list and one browser's preferences.

```sh
python3 server.py --port 8730 --data .data-next &      # from the repo root; any free port and data folder
cd web && bun scripts/dev.ts --port 8731 --api http://127.0.0.1:8730 --watch
```

Open `http://127.0.0.1:8731/next/` (and `http://127.0.0.1:8731/` for the classic page). `--watch` rebuilds when
`web/src`, `web/index.html` or `static/app.css` changes; reload the page to see it. `bun run dev` is the same with the
default ports.

## Build

```sh
bun run build          # web/dist: index.html, app.js (+ map), app.css
```

`app.js` is one classic script (`format: 'iife'`), production React, minified. Paths in `index.html` are relative,
so the same build works at `/` and at `/next/`. The theme script inline in `index.html` is the classic one: a server
with a CSP must allow it by hash, as `server.py` does for the classic page.

Why `Bun.build` and not Bun's HTML-import fullstack server: the fullstack bundler emits ES module scripts and serves
them from its own dev server. jsdom (the smoke test) can't run modules, and the planner server, not a separate dev
server, has to serve the page with its Host, Origin and CSP checks. An explicit build gives three plain files that the
dev proxy serves today and the R1 server can embed in its binary.

## Check

```sh
bun test                                  # golden tests: the TS model against static/js/core.js, links.js, actions.js
bun run typecheck                         # tsc over web/ and tests/visual
cd ../tests/ui && npm install && node smoke-next.mjs    # shell and Settings smoke checks against /next
```

`smoke-next.mjs` starts its own `server.py` and dev server. It needs `bun` on `PATH` (or `BUN=/path/to/bun`).

### Visual parity

`tests/visual/shoot.ts` screenshots the same states from `/` and `/next/` in headless Chromium and writes a pixel diff
per state to `web/.shots/` with `summary.md`:

```sh
PLANNER_INTEGRATIONS_ADMIN_TOKEN=<16+ chars> python3 server.py --port 8730 --data "$(mktemp -d)" --integrations &
cd web && bun scripts/dev.ts --port 8731 --api http://127.0.0.1:8730 &
PLANNER_INTEGRATIONS_ADMIN_TOKEN=<same> bun run shoot     # or: bun run shoot -- --only shell,settings-gen
```

It uses `playwright-core` (no browser download) with `/usr/bin/chromium`, or `$CHROMIUM`. The clock is pinned, the
viewer's preferences are set, and panels of surfaces not yet ported are hidden on both sides. Each state is shot at
1440 and 390 wide, light and dark. A pixel counts as different when it doesn't match within one pixel or after 3×3
averaging (the sub-pixel shifts Radix's whole-pixel positioning makes, shown yellow); a state fails above 0.1% of
pixels.
