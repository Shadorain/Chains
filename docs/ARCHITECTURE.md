# Architecture

## Repository layout

```
server.py              Python 3.8+ stdlib HTTP server + SQLite storage + JSON API
static/index.html      Page markup; loads app.css and js/*.js (relative paths)
static/app.css         All styles
static/js/             The app script as classic scripts, loaded in order (below)
data/                  Live data (planner.db). Gitignored. Never touch.
tests/test_server.py   API tests (unittest, stdlib)
tests/ui/              jsdom smoke test (dev-only, npm)
docs/                  This file, DECISIONS.md, BACKLOG.md
Dockerfile, docker-compose.yml, start.sh, start.bat
```

## Server (`server.py`)

- `ThreadingHTTPServer`, but every API request runs under one global `LOCK`
  with its own SQLite connection (WAL mode). Simple and safe for a handful of
  users.
- Tables:
  - `plans(id, name, created, updated, updated_by, rev, archived, data)`:
    `data` is the plan JSON, stored whole.
  - `versions(id, plan_id, rev, ts, user, note, nchanges, data)`: full
    snapshots.
  - `changes(id, plan_id, rev, ts, user, item_id, item_type, item_name, field, old, new)`:
    one row per changed field.
- **Saving** (`PUT /api/plans/{id}` with `{data, base_rev}`):
  - If `base_rev` is stale, the server answers 409 and the client shows the
    conflict dialog.
  - Otherwise `diff(old, new)` compares items (`ITEM_FIELDS`), links (added,
    changed or removed), releases (`REL_FIELDS`), the title and the map layout
    settings (`stepW` per step, `taskW`, `taskLabel`; item id `plan`). Each
    difference becomes a `changes` row. A changed priority order (`prio`,
    #73) is one row per save: when one task's move explains it, a
    "Priority" row on that task (old and new rank, or "Not prioritized"),
    else a "Priority order" row on `plan` listing the old and new order.
    Tasks deleted in the same save are left out, so a delete logs only
    "Deleted".
  - Versions coalesce: autosaves from the same user within
    `--coalesce` seconds (default 120), with no note, update the latest
    version instead of adding one.
- **Attribution**: the `X-User` header (URL-encoded) from the name box in the
  sidebar.
- **Static files** come from `static/` (subfolders included), with a
  path-traversal guard. `.js` and `.css` content types are pinned in `main()`.
  Unknown paths without an extension fall back to `index.html`.
- The full route list is in README.md under "API".

## Client (`static/`)

`index.html` is markup only. `app.css` holds every style. The script is a set
of classic `<script src>` files (no modules, no bundler) that share globals as
if they were one script. They load in this order, and code that runs at load
time can only use names from its own file or an earlier one.

### Files and sections

| File (banner) | What's there |
|---|---|
| `js/core.js` | constants (`TYPES`, `LBL`, `KIND`, `XS`, `ZO`), date helpers (`dn`, `fd`, `iso`), `mk()`, `sample()`, `blank()`, `norm()`, `mut`/`undo`, `compute()` (including `C.rank`, each ranked task's priority from 1), `relStats()`, `calc()`, `recalc()`, filter (`FST`, `flt`, `fltSet`, `stepsShown`), `rowsVisible()`, the map's row mode (`prioRows`) and `prioPut()`, `selChain()`, `focusSet()` |
| `js/scroll.js` | scrolling for the Map, Grid and Gantt (decision 23): each view's sideways offset (`HSV`, `hsGet`/`hsSet`, `hsFit` after a render, `hsReveal`), its sticky scrollbar (`.hsb`, `HSB`), wheel and touch-swipe handling, and the sticky stack's measured heights (`stickTops()`: `--ab`, `--stk`) |
| `js/board.js` | link routing (`poly`, `route`, `fanOut`, `laneOut`, `xings`, `tagAt`), `renderStats`, `renderTimeline`, `renderBoard`, drawer (`renderDrawer`, `depBlock`, `depCard`, `moveRow`, `gateRow`), `render`, `soft`, actions (`moveTo`, `moveGate`, `addItem`, `addRel`, `del`, `move`), board drag (`dragMove`/`dragEnd`), drawing links on the map (`lkShow`, `lkHit`, `lkMove`/`lkEnd`), nudging lines (`lnDraw`, `lnSet`, `lnMove`/`lnEnd`), timeline drag (`tdMove`/`tdEnd`), map/drawer/toolbar handlers; `// ===== views`: `renderView`, `renderGantt`; `// ----- releases`: `openRel`, release list and release page (`relListHtml`, `relPageHtml`, `renderRelv`), the sidebar release list (`renderRailRels`), `relSay` (overdue/at-risk text shared with the drawer) |
| `js/store.js` (`// ===== storage`) | `LS` (safe localStorage), `Store` (server or local mode), `save`/`flush` autosave, conflict dialog, `openPlan`, `renderPlans`, `newPlan`, `boot` |
| `js/grid.js` (`// ----- grid`) | `GCOLS`, `GEDIT`, `cellHtml`, `gridRows`, `renderGrid`, keyboard moves, `gridEdit`, `setCell`, `parseDeps` |
| `js/history.js` (`// ===== history`) | change log and versions panel (`loadHist`, `renderHist`) |
| `js/import.js` (`// ===== import`) | CSV parser, `.xlsx` reader (zip + `DecompressionStream`), column guessing (including Jira exports), `buildImport`, `impMatch`/`impApply` (re-import updates matched items). The Jira download, `jiraCsv`, sits next to `csv` in `board.js` |
| `js/wiring.js` (`// ===== wiring`) | menus (Settings and More in the app bar, the toolbar's Add menu with arrow-key support, `placeMenu` for toolbar menus), filter menu (`renderFlt`, `fltLoad`, `fltSave`), the System settings panel (`sysPanel`, `setTheme`), dialogs, rail (including the release list) and tabs; ends with `boot()`, so it loads last |

### Data model (plan JSON, `S`)

```js
{
  title, view: 'map'|'grid'|'gantt'|'rel', relOpen, sample, msCollapsed, extCollapsed, relCollapsed,
  itemIds: 'outline'|'key',                  // Plan settings > Item IDs; default 'outline'
  ticketUrl: '',                             // Plan settings > Ticket link address; '' = keys stay plain text
  stepW: { '3': 420 },                       // steps' own widths on the map, px at 100% zoom by step number (#53); {} = all default
  taskW: null | 140,                         // Plan settings > Task box width; null = fill the step, else px at 100% zoom (60 to 400)
  taskLabel: 'full'|'key',                   // Plan settings > Task box shows; 'key' = map task bars show only the ticket key (or ID)
  cal: { asof: 'YYYY-MM-DD' | '' },          // status date; blank = today
  tl:  { open, zoom: 'days'|'weeks'|'months'|'quarters', only },
  releases: [{ id, name, target, status: 'planned'|'active'|'released', notes, due,
               gate }],   // gate: release triangle pinned to a later gate on the map (null = auto)
  prio: [taskId, …],                         // priority order (#73), first = 1; tasks not listed are not prioritized. Separate from the
                                             // outline order (S.items); norm() keeps only existing task ids, once each; [] by default
  items: [{
    id, type: 'obj'|'feat'|'task'|'ms'|'ext', parent,   // ms/ext: null (top section) or an obj/feat id ("Show under", display only)
    name, key, owner, status, notes, collapsed,
    deps: [{ id, type: 'FS'|'SS'|'FF'|'SF', lag, st: 'auto'|'blocked', note,
             nudge }],   // nudge (optional): hand offsets of the map line, {x,a,b,y,s,e} in px at 100% zoom
    blocker,            // free text; non-empty makes a task Blocked
    earliest,           // task pinned to a step (null = auto)
    gate,               // milestone/external pinned to a gate (null = auto)
    rel,                // release id; '' = inherit from feature; '-' = none
    target, due, startBy, startedOn, doneOn,   // ISO dates or ''
    team, ref,          // external items: team name, their ticket
    url,                // link override for the item's ticket: a full http(s) URL, or ''
    color               // features: '#rrggbb'
  }]
}
```

`relOpen` is no longer used (it collapsed the old release ledger above the map)
but stays in `norm()` so saved plans round-trip unchanged.

Task `status` is `todo|doing|done|blocked`. Milestone `status` is
`todo|done` (`done` means "mark reached"). External `status` is
`pending|committed|atrisk|delivered|blocked`. `norm()` is the single place
that cleans and defaults all of this, and it must accept every older shape.

### How the layout and states are computed (`compute()`)

- **Codes**: objectives `1`, features `1.2`, tasks `1.2.3`, milestones `M1`,
  externals `X1`. These come from order in `S.items`.
  - `C.code` is always the outline number. The Grid's `findRef()` accepts it
    as well as ticket keys, so typed links work in either mode.
  - `C.lbl` is what the page shows: the same as `C.code`, except that with
    `itemIds: 'key'` a feature or task with a ticket key shows the key.
    Every display site (map, Gantt, Grid, editor, Releases, tooltips, toasts,
    CSV) uses `C.lbl`. Keys are shown in full; the name next to them truncates
    instead. `idk(id)` adds the `idk` class to a row's code span when it shows
    a key, which caps only very long keys (12em) so the name keeps some room.
  - Ticket links (`core.js`): `tkUrl(it)` is the item's `url` override, else
    `ticketUrl` plus the URI-encoded key (`key`, or `ref` for externals; an
    external `ref` that is itself a URL is used as is). `okUrl()` lets only
    `http(s)` through, so anything else stays plain text. `tkHtml()` wraps a
    key in `<a class="tkl" target="_blank">` on the map row labels and the
    Grid's Ticket column; the editor shows an "Open" link (`tkSay()`). Task
    bars don't link, so dragging a bar never opens a ticket.
- **Links**: `C.links(task)` is the task's own deps plus its feature's deps.
  A feature-level link makes every task in it wait.
- **Steps** (`C.step`): positions are measured in step boundaries. A task
  occupies `(step-1, step]`.
  - A link's bound is `at(pred, type[0]) + lag`, where `at` is the
    predecessor's start (`step-1`) or finish (`step`).
  - For a task whose link type ends in `S`, the bound is +1.
  - A task's step is the max of its bounds, at least 1 and at least
    `earliest`.
  - Milestones and externals sit on a boundary (a "gate"): the max of their
    bounds, at least 0 and at least `gate`.
  - `C.minOf(id)` is where an item's links alone would put it, and
    `C.whyMin(id)` names the link that sets that.
  - `C.N` is the deepest step.
- **Satisfied**: a link whose predecessor side is `S` needs the predecessor
  started; `F` needs it done.
- **Effective state** (`C.eff`), in priority order:
  - Tasks: `done`, then `blocked` (status, blocker text or a blocked link),
    then `doing`, then `waiting` (an unsatisfied `?S` link), then `ready`.
  - Milestones: `reached` or `open`.
  - Externals: their status.
- **Warnings** (`C.warn`): a task's status contradicts a link (started
  before an `?S` link was satisfied, or done before an `?F` link was).
- **Chains**: `C.chain` marks items held up by a blocker anywhere upstream
  (red outline). `C.lateUp` marks items held up by overdue work (orange
  outline).
- **Critical path**: walked back from the deepest unfinished task through
  the binding link.

### Date flags (`calc()` → `C.df[id]`)

| Flag | Meaning |
|---|---|
| `ls` | Late start: not started and past `startBy` |
| `od` | Overdue: not done and past `due` |
| `rk` | At risk: an unsatisfied predecessor ends after this item's `startBy`/`due` (or an external is marked at risk) |
| `sl` / `fl` | Started late / finished late (info only) |

"Today" is `C.T`: the status date if set, otherwise the real date.
Releases get `od`/`rk` from their tasks and externals.

### Views

- **Scrolling** (`scroll.js`, decision 23): the page does all vertical
  scrolling for the Map, Grid and Gantt. Each view's box (`#board`,
  `#gridv`, `#ganttv`) is `overflow: clip`, which is not a scroll container,
  so its header (`.hdr`, the Grid's `th`, the Gantt's `.tla`) is
  `position: sticky` against the page at `top: var(--stk)`, under the sticky
  app bar and toolbar (`stickTops()` measures them into `--ab` and `--stk`).
  Sideways scrolling is the view's own: `hsSet(view, x)` clamps `x` to the
  content, translates the content (`#grid`, `.gt`, the Gantt's `.tli`) left
  by it and the pinned columns (`HSPIN`: the map's `.labels`, `.corner`,
  `.lr.rlh` and timeline `.tl`; the Grid's `.rn`/`.nmc`; the Gantt's
  `.tlc`/`.tll`) back by it, as inline transforms on those elements only.
  `HSV[view].x` survives re-renders; each render ends with `hsFit(view)`,
  which sizes the view's `.hsb` scrollbar (sticky at the bottom of the
  window, shown only when the content is wider than the box) and re-clamps.
  Wheel `deltaX`, Shift+wheel, the scrollbar and sideways touch swipes
  (`touch-action: pan-y` on the boxes, so vertical swipes stay the page's)
  all go through `hsSet`. Code that moves the map reads and writes `hsGet`/
  `hsSet` sideways and `scrollY`/`scrollBy` up and down; nothing reads a
  box's `scrollLeft`/`scrollTop`. `reveal()` scrolls the page with
  `scrollIntoView` (`scroll-margin` in `app.css` keeps the item clear of the
  sticky header and the scrollbar) and the view with `hsReveal()`. The map's
  own timeline is pinned in its header and scrolls inside itself, both ways.
- **Map** (`renderBoard`):
  - The left label column and the sticky header (step header, collapsible
    timeline, Releases row) sit over an absolutely positioned chart.
  - Links are SVG paths with tags. A link whose end is hidden inside a
    collapsed row (or collapsed top section) draws to that row without a tag;
    tags only show when both ends have their own row on screen.
  - Link tags are off by default (`tagsOn`, toggled by *Link tags* or **T**,
    kept in `planner.tags`). With them off, only the selected item's chain
    links (chain rank > 0) get tags; every other line keeps its tag's markup
    in `geo.lines[i].th`, and `tgShow()` adds it while the pointer is on the
    line's hit band (`.lnh`) or on that tag (`.tgh`).
  - Summary: `renderStats()` fills `#tal` above the toolbar: a status bar
    (`.pbs` parts, one per non-zero task status) with "N of M tasks done",
    muted milestone and external counts (hidden by a container query when
    the chips leave no room) and an attention chip (`.ach`) per non-zero
    problem. Every bar part, chip and the externals count carries
    `data-focus`; clicking toggles `focus`. It also writes the header's
    *As of* button (`#asof-btn`, opens Plan settings). Phones fold the chips
    behind `.amore` (`smryOpen`, view-only).
  - Focus: `focusSet()` is the set of ids a selection, release or summary
    bar part or chip highlights; items and links outside it get `dim`. With an item
    selected (`sel`), `selChain()` splits that set into `base` (the item,
    or every task under a feature or objective), `up` and `down`, both
    transitive. Links then get a chain rank instead of `dim`: `cl1` for a
    link into or out of `base`, `cl` for one into `up` or out of `down`, and
    `hid` (not drawn) for the rest, even when both ends are in the chain.
    Ranked links draw last, so the chain sits on top; routing is unchanged.
    `#grid` gets `sfo`, which fades items outside the chain further, and
    chain rows get an Upstream/Downstream pill (`.fdir`). With a release
    selected (`selRel`) the set is its tasks plus everything still open
    that they wait on, however far back (`relStats()`: `todo` its
    unfinished tasks, `up`/`ms`/`xt` the unfinished outside tasks,
    milestones and externals, `need` all of these), and `#grid` gets `sfo`
    too. Outside work gets a dashed outline (`.b.rpre`) and a dashed
    *Needed* pill (`.fdir.rpre`); the release's done tasks show at half
    strength (`rdn`); links with an end outside the set are `hid`, as for a
    chain. Selecting a release (triangle, its label or *Show on map*) opens
    the objectives and features holding its tasks and the outside tasks
    they wait on (`relShow`), and the status filter keeps all of them
    shown. The release editor starts with what's left to release
    (`relLeft()`; each part lists its items, `relLst`) and, on the map, a
    *Hide the rest* box (`relHide`, view only): `relHideSet()` (`C.hr`)
    keeps only the rows holding the highlighted set, and `recalc()` turns
    it off once that release isn't selected. Each release label in the
    Releases row ends with its count left (`relLeftShort()`).
  - Geometry lives in `geo` (`LW`, `CW`, `CW0`, `w0`, `ex`, `N`, `vs`, `cu`,
    `cx`). Steps can differ in width (#53): `ex[ci]` is the x of visible
    column `ci`'s left edge (`ex[NC]` the chart's right end; `geo.ex` has one
    more gate, a default width on, for dragging into a new step), and `bx(g)`
    turns a step boundary into an x position by reading it. `geo.cu(x)` and
    `geo.cx(u)` convert a chart x to a position counted in steps and back,
    used to keep a step in place across redraws. When the filter closes up
    empty steps, `vs` is the list of visible steps; a hidden step's own width
    comes back when it shows again. The chart and the Releases row draw one
    column line per gate (`.colln`).
  - Task bars (`bL(s)`/`bR(s)`) fill their step minus `P` each side, or with
    `S.taskW` set are that wide (times `mapZ`) from the start of their step.
    `gap(j)` is the free space at the gate before visible column `j`, from
    the end of column `j-1`'s bars to the start of column `j`'s; it is `2P`
    when bars fill their steps and wider with fixed bars in a wide step. With
    `S.taskLabel` `'key'` a task bar shows just `tkKey(it)`, or `C.lbl` when
    there is none; its tooltip is unchanged.
  - The header (`.hdr`, sticky to the page) has up to three rows: the step
    headers (`.hst`), the timeline (`.tl`, from `renderTimeline()`; #52) and,
    when the plan has releases, the Releases row. Its height is measured
    after drawing (the timeline's own header wraps when narrow) into
    `geo.HH`, the chart's `top` and `--hh` on `#board` (for `scroll-margin`).
    Open, the timeline's dated rows sit in `.tlb`, which scrolls both ways
    on its own (scroll position kept across redraws). Its height is
    automatic (as tall as its rows, a `max-height` of `TLAUTO`, 380px) or
    the viewer's choice (`tlH`, a `height` of at least `TLMIN`, the date
    row plus two rows). Either way it stays within `tlMax()`, which keeps
    the whole timeline within 70% of the window under the toolbar; a window
    height change that moves the limit redraws. It is set by dragging the
    timeline's bottom edge (`.tlrz`, `role="separator"`;
    `tz`/`tzMove`/`tzEnd`), Up/Down on the focused edge, or a double-click
    to reset (`tlSet`). The timeline doesn't zoom, so the height is plain
    pixels. The Releases row (`.hrl`, decision 22): each release with
    tasks (`C.rel`, `land` > 0) is
    a down-pointing triangle (`.rmk`, state classes `planned`/`active`/
    `released`, `late` for `od`, `risk` for `rk`) on the gate after its
    landing step, or the later gate it's pinned to (`at`, `bx(at)`), so one
    landing in a hidden step sits at the gap marker. Releases on the same gate sit side by side, centred on it,
    and their labels (`.rml`: name, then date or state) stack after them,
    cut short before the next gate's group. The row's label (`.lr.rlh`,
    `data-tog="__rel"`) counts releases released, lists the ones with no
    tasks in its tooltip, and toggles `S.relCollapsed` (triangles only).
    Clicking a triangle or its label sets `selRel`, as *Show on map* does.
    `.rgl` is the release's gate line, from under its triangle to the
    bottom of the header row and again down the whole chart: faint dashes,
    solid once released, late colour when overdue, full strength while
    it's selected (`on`) or hovered or focused (`hov`, `relHov()`).
  - Dragging a bar sideways pins the task to a step (`moveTo`): the step
    under the bar's middle (`geo.ex`, as steps can differ in width). Dragging a
    milestone or external marker pins it to a gate (`moveGate`); dropping it
    earlier than its links allow snaps it to the earliest valid gate; a marker
    lands on the gate nearest where it is dropped. A
    release triangle drags the same way (`drag.rel`, `moveRelGate`): it pins
    the release's `gate`, never before its landing step (`land`); the
    release editor has the same Earlier/Later gate and Reset buttons
    (`relGateRow`).
  - Hovering a task bar, milestone or external shows a handle on its start
    (left) and end (right) edge (`lkShow`). Dragging a handle onto another
    item adds a link to the item dropped on (`lkMove`/`lkEnd`): the dragged
    edge is the predecessor's, the drop edge the successor's, so end → start
    is FS, start → start SS, end → end FF, start → end SF. Duplicates and
    loops (`downOf`) are refused. `renderBoard` records each item's edge
    points in `geo.pt` for the handles and the drop hit test (`lkHit`).
  - Links are laid out in two passes (decision 21). First `renderBoard`
    collects every link it draws, after de-duplication and the collapsed-row
    handling, as one automatic route per path (`rts`), each with its two
    ports (`port()`: `x` on the edge, `c` the row centre, `y` the end, `hh`
    half the bar height, `sl` how far a stub may slide, `m` on a task bar the
    free space beside that edge (`gap()`); milestones and
    externals are `v` ports that attach `vd` above or below the marker).
    Hidden chain links count too, so selecting an item doesn't move lines.
    `fanOut()` groups ends by row and edge x (top or bottom for a marker),
    sorts each group by the other end's row then x (for a marker, by the side
    its line comes from) and spaces them along the edge, an arrowhead (9px)
    apart or wider, squeezed evenly when the bar is too short; a lone end
    stays on the centre. `laneOut()` then gives each movable piece (`x`, `a`,
    `b`, `y`) a lane (`ln`, how far it moves off the default place):
    longest pieces first, each takes the lane beside the fewest other lines,
    then crossing the fewest (`xings()`), then nearest its default, within
    the free space between steps (`gap()`) or the gap between rows it runs in
    and `route()`'s limits; two
    nearby pieces swap lanes when that makes fewer crossings. Where the free
    space is wider than the usual `2P` (fixed task bars in a wide step), the
    channels in it space their lanes further apart, sharing out the extra
    width. Then each line
    is routed with `route(a, b, ln, ...)`. Tags (`tagAt()`) step aside from
    other tags, arrowheads and line starts where their line allows.
  - Lines can be nudged by hand (decision 20). `route()` returns each
    line's corner points (`p`), what each segment is (`ks`: `s`/`e` the
    stubs leaving and entering a bar, `x` the channel, `a`/`b` a detour's
    channels beside the item it leaves or enters, `y` the detour, `''`
    fixed) and each piece's `[auto, lo, hi]` limits (`lim`). A channel's
    limits run between the bars it joins, so with fixed task bars they cover
    the whole free space; a channel open on one side, or a detour's channel,
    may move out `M` (a row height) from its item, or across the free space
    beside the bar (`m`) when that is wider. A link's
    `nudge` shifts those pieces off their automatic place (end and lane
    included, times `mapZ`), clamped to the limits; an end's limits are the
    bar's (`c ± sl`), not its neighbours' ends. Without a nudge the route is
    exactly the automatic one. `renderBoard` draws an invisible hit band
    (`.lnh`, in the `svg.lnhs` layer above the lines and below the bars) per
    movable piece of each line that shows, and keeps each line's
    `draw(nudge)` in `geo.lines` so dragging (`lnMove`/`lnEnd`) redraws the
    line, its tag and underlay live and saves once with `mut()`. Lines that
    would draw on the same path draw once; a nudged one draws on its own,
    from the same automatic route.
  - Zoom (`mapZ`, 0.5 to 2) is a redraw, not a CSS transform:
    `renderBoard` multiplies its geometry (`LW`, `CW`, row height, offsets)
    by `mapZ` and sets `--z` on `#grid`; map text and marker sizes in
    `app.css` are written `calc(Npx*var(--z,1))`. `.tl` resets `--z` to 1,
    so the embedded timeline keeps its own scale. `zoomTo()` batches
    requests to one redraw per frame and keeps the point under the cursor
    in place. Drag code reads `geo`, so it follows the zoom.
  - The label column's width (`lbW`, at 100% zoom; `null` is the default
    for the window size, 170/250/330px) is set by dragging its right edge
    (`.lbw` in `.corner` and `.labels`), Left/Right on the focused edge, or
    a double-click to reset (`lbSet`). `lbWidth()` clamps it to 120px and
    60% of the visible width at the current zoom, and it feeds `LW` and the
    step width `CW` when that is automatic. Under 240px `#grid` gets `lbn`,
    which hides owners and release pills. `lbSet` keeps the first visible
    step in place.
  - Step widths (#53, decision 25). Each step can have its own width, saved
    with the plan in `S.stepW` (px at 100% zoom by step number), so everyone
    sees the same layout and nudged lines land in the same place. Steps
    without one use the default width `CW0` (`CW` is it times `mapZ`): the
    viewer's choice (`stDef`, a per-browser preference) or, with none, the
    room left after the labels column, at least 146px (126px under 600px
    wide), and a ticket key's minimum (`keyW()` + 68px) when bars fill their
    steps. There is no maximum; no step is narrower than `stMin()`: the fixed
    task box width plus 28px, else 60px (`STMIN`). Dragging the right edge of
    a step header (`.stw`, in the header's step row `.hst`;
    `stD`/`stMove`/`stEnd`) resizes that step live (`stLive`, read by
    `stOwn()`), then saves it with one `mut()` (`stPut`). Shift+drag changes
    `stDef` (`stSet`), keeping the dragged step's left edge in place, or the
    map's start when that would scroll past it, so the edge stays under the
    pointer; `#grid` keeps its starting `min-width` meanwhile so the scroll
    position is never clamped. Left/Right on a focused edge resize its step
    (Shift: the default), a double-click resets the step (Shift: the
    default), and *Plan settings → Reset step widths* clears `S.stepW`.
  - Panning (`pan`, `panMove`/`panEnd`) is view-only: a mouse press on
    empty map space (not `[data-id]`, link tags, handles, the header, labels
    or timeline) that moves 6px slides the map sideways (`hsSet`) and
    scrolls the page up and down (`scrollTo`) with the pointer, so the sticky
    header and labels keep working. Its `pointerdown` runs
    in the capture phase; while Space is held (`spaceOn`) it starts over bars
    too and stops the press reaching the bar, link and date drag handlers.
  - Reordering rows (`rowMv`, `rowMvStart`/`rowMvAt`/`rowMvEnd`): a press on
    a `.labels` row that moves 6px vertically drags it and the rows shown
    under it. `rowSlots` lists the drop spots from `rowsVisible()`: before or
    after a row of the same type (after = below its subtree), or into an
    objective or feature showing none of that type; milestones and externals
    only among siblings with the same `parent`. The drop calls `placeItem`,
    which only moves the item in `S.items` and sets `parent`; the editor's
    *Move up*/*Move down* (`move`) and task *Feature* field use it too.
  - **Priority rows** (#73, `prioRows`, toolbar *Rows: Breakdown | Priority*):
    `renderBoard()` takes `rowsVisible({prio:true})` instead, and nothing
    else about the map changes: steps, bars, links, nudges, critical path,
    flags, chain and release focus are computed as before. Rows have no
    indent; a task row shows its rank (`.prk`) and a feature pill (`.fpl`,
    in the feature's colour), the divider is a `.lr.nph` row. A link drawn
    on a feature (its `deps`) draws to each of its tasks shown, since there
    are no feature rows (`m` in the link loop is the row end; `n` stays the
    link's owner for nudges and tags). Milestones and externals all sit in
    their top section (`anc()` sends a collapsed one there too). Only task
    rows drag: `prSlots` gives the drop spots (before each ranked task shown,
    after the last, and under the divider, which unranks it) and the drop
    calls `prioPut()`. The editor's *Move up*/*Move down* call `prioMove()`
    while Priority rows are on. *Expand all* and *Collapse features* are
    disabled.
  - Objective and feature rows end in a "+" (`.lra`, `data-addto`) that
    adds a feature or task under that row through `addItem()`. With a mouse
    it shows on hover or focus, over the owner and release pill
    (`@media(hover:hover)`); on touch screens it is always shown in the row.
- **Grid** (`renderGrid`):
  - Columns come from `GCOLS`; which cells each type can edit comes from
    `GEDIT`.
  - Keyboard navigation works as in a spreadsheet.
  - "Depends on" accepts text like `1.2.3 SS+1, M2`.
  - *Priority* (#73) edits a task's rank like the editor's Priority field
    (`setCell` → `prioPut()`). Its header (`.gsb`, `gsort`) sorts the Grid
    by priority: `gridRows()` then returns `rowsVisible({prio:true})`, with
    no "+ Add" rows. View only and not remembered.
- **Gantt** (`renderGantt` → `renderTimeline(...,true)`): dates only. Bars
  can be dragged or resized to change `startBy`/`due`. The date header
  (`.tla`) sticks under the toolbar; opening the view (`tlReset`) puts today
  in the middle of the dates, and later redraws keep the sideways place.
- **Releases** (`renderRelv`): the list of releases, or one release's page
  when `relPage` is set (progress, tasks, features, outside and external
  dependencies, notes). "Edit release" opens the release in the drawer
  (`selRel`); "Show on map" switches to the map with `selRel` set so the
  release's work is highlighted. The sidebar lists the same releases under
  the plans (`renderRailRels`).
- Map, Grid and Gantt take their rows from `rowsVisible()`, which applies
  collapse state, the status filter and, on the map, a release's *Hide the
  rest*. `rowsVisible({prio:true})` (the map's Priority rows, the Grid sorted
  by priority) leaves out objective and feature rows: the top sections
  (every milestone and external), then the ranked tasks by `C.rank`, a
  "Not prioritized" divider (`{id:'__np', type:'nph'}`) and the unranked
  tasks in `C.order` order. Collapse state doesn't apply; the filter and
  *Hide the rest* do.
  - The *Milestones* and *External dependencies* sections hold only the
    milestones and externals with no `parent`, and disappear when empty.
    One with a `parent` ("Show under" in its editor) is listed right after
    that objective's or feature's own rows, at feature depth under an
    objective and task depth under a feature (`lvlOf()`).
  - Placement is display only. `compute()` numbers `M#`/`X#` from
    `S.items` order wherever they're shown, and code that walks the outline
    keeps filtering `kids[...]` by type, so a placed milestone is never
    counted as a feature or task. `norm()` drops a `parent` that isn't an
    objective or feature back to `null`.
  - A collapsed objective or feature shows the markers of everything placed
    under it (`placedIn()`) on its own row, like a collapsed top section.
    Deleting it moves those items back to their top section (`del()`).

### Toolbar

- One row directly above the active view, sticky under the app bar (`top: var(--ab)`): view tabs, on the map only the
  *Rows: Breakdown | Priority* switch (`#rows-sw`, #73), Filter,
  **Add ▾** (objective, feature, task, milestone, external, release), Undo, Expand all,
  Collapse features, Critical path, Link tags, then map zoom (`−`, level,
  `+`), Legend and Full screen pinned to the right end (`position: sticky`).
- *Add ▾ > Feature/Task* go under the selection, else the last objective or
  feature on the map (`addHome()` in `board.js`). The menu shows where they
  will go, or keeps them `aria-disabled` with a hint when there's nowhere yet
  (`addState()` in `wiring.js`). `addItem()` expands every ancestor, and if
  the status filter hides the new task's status it says so in a toast (the
  filter keeps the selected item visible).
- It never wraps. When it doesn't fit it scrolls sideways, so its menus are
  `position: fixed` and placed by `placeMenu()` to avoid being clipped.
- The "Showing X of Y tasks" filter summary sits on its own line under the
  toolbar, only while a filter is on.
- In the Releases tab the tools that only affect Map, Grid and Gantt (Filter,
  Expand all, Collapse features, Critical path, Link tags) are disabled.
  Zoom is disabled outside the map.
- *Legend* (`lgdOpen()` in `wiring.js`) opens `#lgd`, a panel over the view
  placed by `placeMenu()`. Its markup is static in `index.html`, and every
  swatch is the real element the views draw (`.b`, `.dot`, `.mk`, `.xk`,
  `.tk`, an SVG `path.e` ...), taken out of absolute positioning by `.lgd`
  rules, so it can't drift from the map. Entries carry `data-v` (`map`,
  `gantt`, `list` for Grid and Releases); `renderView()` sets
  `#lgd[data-view]` and CSS hides what doesn't apply. Esc or a click
  outside closes it. Open or closed is never saved. The timeline and Gantt
  have no key strip of their own; their entries live in the legend.
- *Full screen* (`fullScreen()`) adds `.fullmap` to `#app`, which hides the
  sidebar, header and plan summary so the toolbar and view fill the window
  (Legend still opens over it), and asks for browser full screen on the
  whole page (so the drawer and dialogs still show). The page still scrolls
  as one, with the toolbar at the top (`--ab` measures 0). Without the
  Fullscreen API the class alone is the fallback. Esc exits; it works from
  any tab.
- The right-side panels (the editor drawer `#dr`, History `#hp`, System
  settings `#sysp`) close on a pointer click outside them, in `wiring.js`.
  A capture-phase `pointerdown` on `document` records a press outside the
  panels, dialogs (`.ov`) and line nudge bands (`.lnh`); the matching
  `click` lets the target's own handlers run and then, on a `setTimeout`,
  closes the open panel unless the click itself changed which panel or item
  is open (`panelSig()`), so clicking another item switches the editor and
  clicking the open one toggles it as before. Drags (`noClick`), presses
  that moved more than 6px and keyboard clicks (no press) leave it open.
  Every close of the editor goes through `closeEditor()` in `board.js`,
  which blurs a focused drawer field first so its `change` commits.

### Storage (`Store`)

- **`server` mode** (when `api/health` answers): saves go to the API.
- **`local` mode** (`file://` or no server): saves go to localStorage. There
  is no history in this mode.
- Autosave is debounced in `save()` and done in `flush()`. On a 409 the
  conflict dialog offers "load theirs" or "keep mine".
- Per-viewer preferences use `LS` keys (`planner.user`, `planner.last`,
  `planner.flt.<planId>`, `planner.rows.<planId>` for the map's Rows switch
  (`prio` Priority, else Breakdown), `planner.mapzoom` for the map zoom, `planner.tags`
  for Link tags (`1` on; missing or empty is off), `planner.lbw`
  for the map's Work breakdown column width, `planner.stepw` for its default
  step width (empty is automatic; steps' own widths are in the plan),
  `planner.tlh` for its timeline's height in
  pixels (empty is automatic), `planner.drw` for the editor panel's width
  (shared by Plan settings and Release) and `planner.hpw` for History and
  System settings (empty is the default 440px; set by dragging a panel's left
  edge, `.drh` in `index.html`, through `--drw`/`--hpw` on `<html>`),
  `planner.theme` (`system` | `light` | `dark`) for *System settings* > *Theme*, and
  `planner.plansrail` / `planner.relrail` for the sidebar's Plans and
  Releases sections being collapsed) and never go into plan data. The
  `planner.` prefix is from the app's old name and stays (decision 24).
- *Settings* in the app bar has two entries. *Plan settings* (`calForm()` in
  the editor drawer) holds options saved in the plan, for everyone. *System
  settings* (`sysPanel()`, its own side panel `#sysp`, like History) holds
  per-viewer options kept in localStorage. New settings go in whichever of the
  two matches where they are stored.
- Theme: `setTheme()` in `wiring.js` sets `data-theme` on `<html>` (removed
  for System, so CSS `color-scheme: light dark` follows the OS live). A tiny
  inline script at the top of `<head>` applies the saved choice before the
  stylesheet loads, so there is no flash. Colours come from `light-dark()`
  variables; the sidebar is dark in both themes (`.rail{color-scheme:dark}`).
