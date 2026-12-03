# Relyk Chains: guide for coding agents

Read this first. It applies to every agent and model in this repo (omp, Claude
Code, anything else). `CLAUDE.md` points here.

## Start and finish every issue

The owner merges from GitHub, so work isn't done until it's a PR there. This
applies in the main checkout, a `.wt/` worktree and an Orca workspace alike.

1. **Before changing anything**, run `scripts/start-issue.sh <n>` (or
   `<n> fix`, `<n> docs`) where you'll work. It makes `feat/<n>-<title>` from
   the latest `main` and checks it out, links it to the issue and moves the
   card to *In progress*; if the branch exists it switches to it. Orca starts
   a workspace on its own `relyk4/<slug>` branch, which isn't linked to the
   issue: run the script anyway and work on the branch it makes. No issue
   yet? Create one with `gh issue create` first. Never commit to `main`.
2. Do the work and run *Check before a PR* below.
3. **Finish with a PR, not a local commit:** commit, `git push -u origin HEAD`,
   then `gh pr create --base main` with the filled-in
   `.github/pull_request_template.md` as the body, saying `Closes #<n>`.
   Give the owner the PR link. Can't push or open it? Say so and why.

## What this is

An offline dependency planner for one project manager now and a small team
later. Objectives → features → tasks are laid out in **steps** (sequence, not
dates) by typed links (FS, SS, FF, SF, with lag), plus milestones, other
teams' deliverables ("externals"), releases and dates. The same data has four
views: **Dependency map** (the main one), **Grid**, **Gantt** and
**Releases**. Plans, every version and a field-level change log live in one
SQLite file. *Relyk* is "Kyler" backwards, said like *relic*.

It must run on air-gapped and classified networks. That drives most rules
below.

More detail:
- `docs/ARCHITECTURE.md`: code layout, data model, how steps, states and
  dates are computed, saving and conflicts.
- `docs/DECISIONS.md`: choices already made. Don't undo one without asking.
- `docs/DESIGN.md`: tokens, components and icons. Read it before changing
  how anything looks. `docs/design-gallery.html` shows every component.
- `docs/BACKLOG.md`: planned work, one issue per item.

Personal, machine-specific notes go in `AGENTS.local.md` at the main
checkout's root (gitignored). Read it if it exists.

## Hard rules

1. **One binary, nothing to install.** Relyk Chains ships as one compiled
   file per platform (`bun run build`): the Bun server in `server/` with the
   React page from `web/` embedded. The server uses only Bun's built-ins
   (`Bun.serve`, `bun:sqlite`, `node:*`); the page bundles react, react-dom
   and the Radix primitives and nothing else. No new runtime package without
   asking. No CDN, web fonts, outside assets or calls to outside hosts (see
   *Working style* for the integrations exception). Python, Node and the
   `devDependencies` are dev tools only (decisions 46 to 50).
2. **Never touch real data.** `data/` holds the owner's live `planner.db`.
   Don't read, change or commit it. Use your own folder:
   `bun run server/main.ts --port 8090 --data .data-dev`.
3. **Old plans and old data folders must keep working.** Plan JSON is stored
   as is, in SQLite and in people's backup files, and a data folder from any
   earlier version (the Python server's included) opens unchanged. New plan
   fields are optional with a default in `norm()` (`web/src/model/core.ts`);
   never rename or repurpose one. Schema changes are additive
   (`CREATE … IF NOT EXISTS`, `ALTER TABLE … ADD`).
4. **The HTTP API is a contract.** Paths, statuses, JSON shapes and error
   texts stay as `tests/test_server.py` and `tests/test_integrations.py` pin
   them; existing scripts and the page rely on them. Change one only on
   purpose, with the test.
5. **Plan edits go through `mutate()`** (or `soft()` while typing) so Undo,
   autosave, versions and the change log see them. View fields kept in the
   plan use `editView()`, view state `setView()`. See `web/ARCHITECTURE.md`.
6. **Plan data reaches the page only through React.** Never
   `dangerouslySetInnerHTML` with plan data. `norm()` limits ids to
   `[\w-]{1,64}`, since imported plans can carry any string; don't loosen it.
7. **Use the design tokens.** No hard-coded colours, sizes, radii or shadows
   (the feature palette `PAL` excepted); colours use `light-dark()` so both
   themes work. Reuse `.btn`, `.seg`, `.menu`, `.panel`, `.dlg`, `.chip`,
   `.field`; icons come from the sprite via `<Ico n="…" />`, never Unicode.
8. **One issue, one branch, one small PR.** No refactors inside feature PRs.

## Run it

```sh
bun install                                            # once: dev tools and the page's packages
bun run dev                                            # page rebuilt on change, server on :8090 with .data-dev
bun run server/main.ts --port 8090 --data .data-dev    # the server alone (after bun run build in web/)
```

One port and data folder per checkout. Open `http://localhost:8090`, then
*Settings* (gear at the foot of the sidebar) > *New sample plan*. The sample
uses every feature and is the fastest way to see a change. `.data-*` folders
are gitignored.

## Check before a PR

1. `bun run test`: the server's unit tests and the page's golden tests (the
   TS model against the classic model in `web/test/classic/`).
2. `bun run typecheck`: tsc over `server/`, `scripts/` and `web/`.
3. `python3 -m unittest discover -s tests`: the API contract suite against
   `bun run server/main.ts` (or `PLANNER_SERVER_CMD=dist/relyk-chains-linux-x64`
   for a built binary). Python 3.8+, standard library only, test-time only.
4. `cd tests/ui && npm ci --ignore-scripts && node smoke.mjs`: the jsdom smoke test (Node
   18+); it builds the page and starts its own server. Add one or two `ok(...)`
   lines for each new feature.
5. For anything visible: `tests/visual/shoot.ts` against the previous build
   (`web/README.md`), and in a real browser with the sample plan: all four
   views, light and dark, a window under 900px wide, a clean console. Attach a
   screenshot.

jsdom notes: the page has no globals; drive it through the DOM and read
results through the DOM or `/api`. React tracks input values: set a field
through `HTMLInputElement`'s value setter (`setv`/`typeTo` in the smoke test).
Closed menus and dialogs are not in the DOM (`!$('#more')`). jsdom lacks
`CSS.escape` and `URL.revokeObjectURL`; don't rely on them.

## How it fits together

- `server/`: the Bun server (`docs/ARCHITECTURE.md` lists its modules). It
  serves `web/dist` from disk when run from source, or the copies embedded in
  the binary.
- `web/`: the React page. `src/model/` is pure TypeScript (no React, no DOM),
  `src/state/` the store, `src/surfaces/` one file per surface, `src/ui/` the
  shared Radix patterns, `src/app.css` every style. Conventions:
  `web/ARCHITECTURE.md`.
- `scripts/build.ts`: builds the page, then the five binaries and
  `dist/SHA256SUMS`.
- `tests/`: the API contract suite (Python), `tests/ui/smoke.mjs` (jsdom),
  `tests/visual/shoot.ts` (screenshots).

## Saving and the server

- Saves send `base_rev`; a stale one gets 409 and the conflict dialog. While
  `conflicted` is set, autosave stops until the user picks *Load* or *Keep*.
  `flush()` waits for a save in flight. Test any change to
  `save`/`flush`/`openPlan` with two tabs open on one plan.
- A save that changes only view state (`VIEW_KEYS` in `server/config.ts`, plus each
  item's `collapsed`) is kept without a new rev, so browsing never causes
  conflicts. A new view-only plan field belongs in `VIEW_KEYS`.
- Writes must be `Content-Type: application/json` from an allowed Host and
  Origin (IP addresses, `localhost`, the machine's name, `--allowed-hosts`).
  Bad plan shapes get 400.
- The CSP allows scripts from the server only, plus `index.html`'s inline
  theme script by a hash computed at start-up: restart the server after
  editing it. Never add `eval`, `new Function` or another inline script.

## Gotchas

- **Short global class names collide.** Grep `web/src/app.css` and
  `web/src` before adding one (`.ms` became `.mk`; `.ghost` is the map's drag
  ghost).
- **Split text renders off by a fraction of a pixel.** Build a run of text as
  one string (`` {`${n} of ${m} done`} ``); the visual check catches it.
- **Store selectors return what's in the state.** A `useStore` selector that
  builds a new object re-renders forever.
- **Steps are computed, never stored.** Don't give steps dates.
- **Leave link routing shapes alone** unless an issue asks (decision 9).
- **The map files (`Map.tsx`, `mapLayout.tsx`, `mapDrag.ts`, `Editor.tsx`) are shared by many features.** Keep PRs small and rebase often.
- **Stored names keep "planner" on purpose**: `planner.*` and `depmap.v*`
  storage keys, `planner.db`, `data/`, the `planner-data` volume, `PLANNER_*`
  variables. Renaming them loses people's data. New keys use `planner.`;
  everything people see says **Relyk Chains**.
- **Worktrees:** `.wt/<branch>` inside the main checkout (gitignored), for
  example `wt switch -c <branch>` with worktrunk's `worktree-path =
  "{{ repo_path }}/.wt/{{ branch | sanitize }}"`, or
  `git worktree add .wt/<name> -b <branch>`; Orca workspaces live in Orca's
  own folder. Either way, start with *Start and finish every issue*. Give each
  its own server port and `--data` folder.
- **Parallel agents:** use absolute paths (a tool's cwd may be another
  checkout), and stop only servers you started, never by pattern.

## Working style

- The owner is a project manager, not a developer. Write PR descriptions in
  plain language: what changed, how to try it, what behaves differently.
- Visual choices are iterated with the owner. When one is open, pick what's
  most consistent with what's there and say so in the PR.
- No telemetry, analytics or logins. No calls to outside hosts, with one
  exception: integrations (decision 37), made only by the server, only when
  it is started with `--integrations`, only to the base URL an admin typed
  (or GitHub.com's and GitLab.com's fixed API addresses, when an admin picks
  that tab).
  The page itself never calls anything but its own server.

## Git

- Start and finish every issue as described at the top of this file.
- One issue per branch; note other findings in the PR instead of fixing them.
- Commits: short imperative subject. PRs use the template and say
  `Closes #<n>`.
- Never commit `data/`, `.data-*/`, `backups/`, `*.db*`, `node_modules/`, `dist/`,
  `.wt/` or `AGENTS.local.md`.
