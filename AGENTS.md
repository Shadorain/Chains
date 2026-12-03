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

1. **No runtime dependencies.** The server is TypeScript on Bun in `server/`,
   using only Bun's built-ins (`Bun.serve`, `bun:sqlite`), and ships as one
   compiled binary per platform (`bun run build`; decision 46). `server.py`,
   Python 3.8+ standard library only, stays until the cutover (R3) and must
   keep matching it: a server change goes into both, and the Python tests pass
   against both. The page is plain HTML, CSS and classic scripts: no
   frameworks, packages, modules, build step, CDN, web fonts or outside assets.
   Dev tooling (`tests/`, `package.json` devDependencies) is fine.
2. **Never touch real data.** `data/` holds the owner's live `planner.db`.
   Don't read, change or commit it. Use your own folder:
   `bun run server/main.ts --port 8090 --data .data-dev`.
3. **Old plans must keep loading.** Plan JSON is stored as is, in SQLite and
   in people's backup files. New fields are optional with a default in
   `norm()`; never rename or repurpose one. Schema changes are additive
   (`CREATE … IF NOT EXISTS`, `ALTER TABLE … ADD`).
4. **Plan edits go through `mut(fn)`** so Undo, autosave, versions and the
   change log see them. View-only state (filters, zoom, scroll) doesn't.
5. **Escape everything from plan data that goes into HTML** with `esc()`,
   ids included. `norm()` also limits ids to `[\w-]{1,64}`, since imported plans can carry any string; don't loosen it.
6. **Use the design tokens.** No hard-coded colours, sizes, radii or shadows
   (the feature palette `PAL` excepted); colours use `light-dark()` so both
   themes work. Reuse `.btn`, `.seg`, `.menu`, `.panel`, `.dlg`, `.chip`,
   `.field`; icons come from the sprite via `icn(name)`, never Unicode.
7. **Keep `file://` working.** From disk the page stores plans in
   localStorage (`Store.db.mode === 'local'`). New features degrade gracefully
   there (history is server-only).
8. **One issue, one branch, one small PR.** No refactors inside feature PRs.

## Run it

```sh
bun run server/main.ts --port 8090 --data .data-dev   # one port and folder per checkout
python3 server.py --port 8090 --data .data-dev        # the legacy server, same flags
```

Open `http://localhost:8090`, then *Settings* (gear at the foot of the sidebar) > *New sample plan*. The sample
uses every feature and is the fastest way to see a change. `.data-*` folders
are gitignored.

## Check before a PR

1. `python3 -m unittest discover -s tests`: server API tests, against
   `server.py`; then again with
   `PLANNER_SERVER_CMD="bun run server/main.ts"` against the Bun server. After a
   server change also `bun test server` (its unit tests) and `bun run typecheck`.
2. `cd tests/ui && npm ci --ignore-scripts && npm test`: jsdom smoke test (Node 18+), then
   the type check (`npm run typecheck`, also on its own: tsc over static/js with
   `checkJs`, about 2s). The smoke test runs its own server. Add one or two
   `ok(...)` lines for each new feature. A type error means a wrong name or
   shape: fix the code, or the declaration in `tests/types/globals.d.ts` when the
   model gained a field.
3. `for f in static/js/*.js; do node --check "$f" || echo "FAILED: $f"; done`
4. In a real browser with the sample plan: all four views, light and dark,
   a window under 900px wide, a clean console. Attach a screenshot for UI
   changes.

jsdom notes: the globals (below) are on `window`, so a test can read
`w.Sync.intOn` or call `w.eval('Actions.jiraCsv()')`; prefer driving the page
through the DOM. Editor fields take their undo snapshot on
`focusin`: call `.focus()` before changing a value. jsdom lacks
`CSS.escape` and `URL.revokeObjectURL`; don't rely on them.

## How the page fits together

`index.html` is markup plus the icon sprite; `app.css` is every style. The
scripts are classic `<script src>` files, loaded in this order:

| File (namespace) | What's there |
|---|---|
| `core.js` (`Core`) | the global surface (`$`, `esc`, `icn`, `S`, `C`, `map`, `kids`, `sel`, `selRel`, `view`, `mut`, `render`); constants, `panelHd`, `redraw` (re-render keeping focus and typing), date helpers, model (`mk`, `sample`, `blank`, `norm`), `undo`/`histPush`, `compute`, `relStats`, `calc`, `recalc`, filter, `rowsVisible`, priority rows (`prioRows`, `prioPut`), `selChain`, `focusSet` |
| `scroll.js` (`Scroll`) | sideways scrolling of Map, Grid and Gantt; the page scrolls vertically |
| `links.js` (`Links`) | link routing (`poly`, `route`, `fanOut`, `laneOut`, `xings`, `tagAt`) |
| `map.js` (`MapV`) | summary (`renderStats`), feature colours (`PAL`), row helpers, timeline, map (`renderBoard`) |
| `editor.js` (`Editor`) | editor drawer (`renderDrawer`, `closeEditor`), `soft` |
| `actions.js` (`Actions`) | actions (`moveTo`, `moveGate`, `addItem`, `addRel`, `del`, `move`, `placeItem`, `go`, `reveal`), CSV and Jira downloads (`csv`, `jiraCsv`) |
| `drag.js` (`Drag`) | map drags: bars, row reordering, drawing and nudging links, timeline bars, panning |
| `handlers.js` (`Handlers`) | click and key handlers for the views, releases and drawer fields; toolbar toggles |
| `sizes.js` (`Sizes`) | map zoom, resizable Work breakdown column, steps, timeline and side panels; `fullScreen` |
| `views.js` (`Views`) | `renderView`, `renderGantt`, Releases tab (`openRel`, `renderRelv`, `renderRailRels`, `relSay`) |
| `store.js` (`Store`) | `LS`, `db` (storage backend), autosave (`save`/`flush`), conflict dialog, plan list, `boot` |
| `grid.js` (`Grid`) | Grid view |
| `history.js` (`HistV`) | History panel |
| `import.js` (`Import`) | CSV, `.xlsx` and Jira CSV import; re-import updates matched items (`impMatch`/`impApply`) |
| `sync.js` (`Sync`) | Settings > Integrations cards (`intRender`), a plan's Live sync (`syncSet`, `syncCheck`, `syncApply`, Send changes) |
| `find.js` (`Find`) | Quick find (Ctrl/Cmd+K, `/`) and the shortcuts panel (`?`) |
| `wiring.js` (`Wiring`) | menus (`menuSet`), filter, account menu, dialogs, rail, tabs; calls `boot()`, so it loads last |

Each file is one namespace; see *Globals* below. Relative paths only. A new
file needs its own `<script src>` line, a namespace and a place in the
surface list in `core.js`, `tests/ui/smoke.mjs` and here, its path in
`tests/types/tsconfig.json` (load order) and a probe line in `tests/types/probe.js`.

### Globals

Each file is wrapped so everything in it is private, and it exports only what
other files use as one namespace object:

```js
// Classic script, no modules. Private to this file except the Sync namespace it returns; …
var Sync=(()=>{
const helper=…;            // private
let syncSt=null;           // private state
function syncCheck(){…}
const ns={
 intOpen,syncCheck,
 // State: other files read and set these through the namespace.
 get intOn(){return intOn},set intOn(v){intOn=v}
};
return /** @type {Closed<typeof ns>} */(ns);
})();
```

- Other files call `Sync.syncCheck()`; inside its own file a name stays bare.
  State another file reads or sets is exported as a getter/setter pair, so
  `Store.relPage=null` from any file changes the one variable.
- The `Closed<…>` cast is for the type check: tsc lets any property be read off
  a plain JS object literal, so without it `Sync.syncChek()` would pass.
- Namespaces are named after their file, capitalised; `map.js` is `MapV` and
  `history.js` is `HistV` so they don't hide the built-in `Map` and `History`.
  `var`, not `const`, so each sits on `window` where tests reach it.
- The only globals are those 17 namespaces plus core.js's shared surface:
  `$`, `esc`, `icn`; `S` (the plan), `C` (computed results), `map`/`kids` (id
  lookup and children), `sel`/`selRel` (what the editor shows), `view` (the
  open view); `mut()` and `render()`. Keep it that small: anything else goes
  in a namespace. The smoke test fails on any other global.
- To use a private name from another file, add it to its file's `return {…}`.
- No `onclick=` attributes in markup strings (the CSP blocks them anyway);
  handlers are delegated listeners on the containers.

Render pipeline: `mut(fn)` → `render()` → `recalc()` (`compute`, `relStats`,
`calc`, `fltSet` fill `C`) → `renderStats`, `renderRailRels`, `renderView`,
`renderDrawer` → `save()` (debounced). `soft()` redraws without rebuilding
the drawer, for use while typing. Every view renders from `rowsVisible()`.

State worth knowing besides the globals: `Store.relPage`, `Core.flt` the
status filter, `Store.cur` the open plan's id and rev.

## Saving and the server

- Saves send `base_rev`; a stale one gets 409 and the conflict dialog. While
  `conflicted` is set, autosave stops until the user picks *Load* or *Keep*.
  `flush()` waits for a save in flight. Test any change to
  `save`/`flush`/`openPlan` with two tabs open on one plan.
- A save that changes only view state (`VIEW_KEYS` in `server/config.ts` and `server.py`, plus each
  item's `collapsed`) is kept without a new rev, so browsing never causes
  conflicts. A new view-only plan field belongs in `VIEW_KEYS`.
- Writes must be `Content-Type: application/json` from an allowed Host and
  Origin (IP addresses, `localhost`, the machine's name, `--allowed-hosts`).
  Bad plan shapes get 400.
- The page's inline script is allowed by a CSP hash computed at start-up:
  restart the server after editing it.

## Gotchas

- **Short global class names collide.** Grep `app.css` and `static/js`
  before adding one (`.ms` became `.mk`; `.ghost` is the map's drag ghost).
- **Load order matters.** A namespace exists only once its file has run, so
  code that runs at load time can only use its own file and earlier
  namespaces; the elements `Core.board`, `Core.grid`, `Core.views` and
  `Core.dr` are in `core.js` for this. A file's load-time code also must not
  call into a later file that calls back into it: its own namespace isn't
  assigned until its `return`. Never add a top-level name outside the file's
  wrapper; the smoke test lists the globals.
- **Handlers on `#views` ignore `#gridv` and detached targets**
  (`if(!e.target.isConnected||e.target.closest('#gridv'))return;`):
  re-renders replace `innerHTML`.
- **Re-rendering destroys focus.** A panel that rebuilds its markup uses
  `Core.redraw(el, html)`, never `el.innerHTML=`: it keeps focus,
  caret, a value being typed, scroll and open `<details>`. Give focusable
  controls an id or a `data-*` key so it can find them again. Still never
  call `render()` from a field's `input`/`change` while the user is in it:
  Chrome fires `change` on each date segment; use `soft()`.
- **Each grid cell editor keeps its own local `G`.** A shared one committed
  the wrong cell.
- **Steps are computed, never stored.** Don't give steps dates.
- **Leave link routing shapes alone** unless an issue asks (decision 9).
- **The map files (`map.js`, `editor.js`, `drag.js`) are shared by many features.** Keep PRs small and rebase often.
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
