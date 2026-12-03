# web/ architecture and porting guide

How the React app is put together, the rules every ported surface follows, and what is left to port. Read
`docs/DESIGN.md` for the look and `docs/ARCHITECTURE.md` for the model; both still apply.

## Layout

```
web/
  index.html            page template: theme script, app.css, <!--sprite--> (filled from src/sprite.svg), #root, app.js
  scripts/build.ts      Bun.build → dist/ (iife app.js, static/app.css copied verbatim)
  scripts/dev.ts        /next/ from dist, everything else proxied to a planner server
  src/
    main.tsx            createRoot + boot()
    App.tsx             the classic <body>: #app (rail, scrim, main), #dr, #hp, dialogs, #toast
    model/              pure TypeScript, no React, no DOM (golden-tested)
      types.ts          Plan, Item, Link, Computed, ViewCtx…
      core.ts           constants, dates, mk, sample, blank, norm, tkUrl…
      compute.ts        compute, relStats, calc, recalc, fltSet, rowsVisible, selChain, focusSet, helpers
      links.ts          poly, route, fanOut, laneOut, xings, tagAt (shapes frozen: decision 9)
      export.ts         exportText, csv, jiraCsv, csvQ
    state/
      store.ts          the store: S, C, view state, plans, saving, conflicts, Undo, toasts
      hooks.ts          useStore, usePlan, useComputed, useView
      actions.ts        plan actions shared by surfaces (add, expand, zoom…)
      api.ts            the HTTP API (unchanged paths and shapes), download()
      prefs.ts          every planner.* localStorage key, theme
    ui/                 Icon (the sprite), menus (Radix patterns)
    surfaces/           one file per surface: Rail, Main (app bar, summary, toolbar, panels), Settings, Integrations
  test/golden.test.ts   classic static/js run in node:vm beside the port
```

## Where a surface goes

One file in `src/surfaces/`, named after the surface (`Map.tsx`, `Editor.tsx`, `Grid.tsx`, `Gantt.tsx`, `Releases.tsx`,
`History.tsx`, `Import.tsx`, `Find.tsx`). It renders into the container the shell already has, keeping the classic
ids:

| Surface | Container (in) | Shown when |
|---|---|---|
| Map | `#board > #grid` (Main.tsx) | `v.view === 'map'` |
| Grid | `#gridv` | `v.view === 'grid'` |
| Gantt | `#ganttv` | `v.view === 'gantt'` |
| Releases | `#relv` | `v.view === 'rel'` (`v.relPage`: a release's page, null the list) |
| Editor drawer, Plan settings | `aside#dr` (App.tsx) | `v.sel`, `v.selRel` or `v.calOpen` |
| History | `aside#hp` | `v.histOpen` |
| Import dialog | new `Dialog` in App.tsx, overlay `#impd` | `v.importOpen` |
| Quick find, shortcuts | new `Dialog`s | `v.findOpen` (and a new flag for `?`) |

Replace the empty container with your component (`<div id="gridv" …>` → `<Grid />` rendering that same element), so
the ids, classes, roles and `hidden` stay exactly as the classic markup had them. Model code (anything that doesn't
touch the DOM) goes in `src/model/` with a golden test, never in a component.

## Reading state

- `usePlan()` gives `{S, C}`; a new object after every edit or recompute. `C.map` and `C.kids` replace the classic
  globals `map` and `kids`.
- `useView()` gives the view state (`sel`, `selRel`, `view`, `flt`, `focus`, `prioRows`, `critOn`, `linesOn`,
  `tagsOn`, `relHide`, `relPage`, `calOpen`, `histOpen`, `mapZ`, `full`, `railOpen`, `findOpen`, `importOpen`).
- `useStore(s => s.x)` for anything else (`plans`, `cur`, `save`, `server`, `me`, `theme`…). Return something already in
  the state or a primitive; a selector that builds a new object re-renders forever.
- Never copy store state into `useState`. Local `useState` is for what the classic page kept in the DOM only (an open
  `<details>`, a search box, a card's unsaved fields).
- Rows for any view come from `rowsVisible(S, C, {prio})`, the highlight from `focusSet(C, v)`, the chain from
  `selChain(C, v.sel)`, the filter from `C.fs` and `stepsShown(C, v.flt)`.

## Changing state

| Change | Call | Undo | Saved |
|---|---|---|---|
| A plan edit (rule 4) | `mutate((S, C) => { … })` | one step | yes, debounced |
| Typing in a plan field | `beginEdit()` on focus, `soft(S => { … })` on input | one step per field visit | yes |
| View fields kept in the plan (`collapsed`, `msCollapsed`…, VIEW_KEYS in server.py) | `editView((S, C) => { … })` | no | yes, no new rev |
| View state | `setView({ … })` | no | no (except `S.view`) |
| A per-browser preference | a setter in `store.ts` (`setLines`, `setTheme`, `setFlt`…) writing `prefs.ts` keys | no | localStorage |

- `mutate()` edits `S` in place, then recomputes `C` (the classic `render()` minus drawing), publishes and schedules a
  save. Return values pass through.
- `soft()` publishes `S` at once (the field shows what was typed) with the last `C`, and recomputes 180 ms later. Only
  for value changes, never structure (adding, deleting, moving items).
- Saving follows `store.js` exactly: `PUT /api/plans/:id` with `base_rev`; 409 opens the conflict dialog and holds
  autosave until Load or Keep; 404 stops saving; 5xx and network errors retry after 5 s. `flush()` waits for a save in
  flight; call it before anything that reads the saved plan on the server (Save version, Live sync).
- New preferences: add the key to `K` in `prefs.ts` under `planner.` (AGENTS.md: stored names keep "planner").
- New view-only plan fields still need `VIEW_KEYS` in the server.
- Messages: `toast(text)`.

## Radix usage

Radix parts are unstyled; the classic classes style them. Two patterns, in `src/ui/menus.tsx`:

- `Menu` (role=menu lists: More, View, Add) with `Item`, `Check` (menuitemcheckbox) and `Sep`. Items are
  `<button role=menuitem>` via `asChild`, with the classic ids and `data-*`. `onSelect` runs after the menu closes.
- `Pop` (popovers holding fields: account, Filter). For one that needs its own header (Legend), use
  `@radix-ui/react-popover` directly as Main.tsx does, with `style={inFlow('popover')}`.
- Both: your own `<button>` is the trigger (with its classic id and classes) and toggles on click, as `menuSet()` did;
  content is portalled into `<body>` with the classic id, class and `aria-label`; placed 6 px under the trigger and
  slid inside the window (8 px), flipping up when there's more room above. `.menu` is `position:fixed` in app.css, so
  Radix content always carries `inFlow(…)`, or Radix measures it as 0×0.
- Dialogs: `Dialog.Overlay className="ov" id="…"` wrapping `Dialog.Content className="dlg …"` with `aria-modal`,
  `aria-labelledby` set to the classic heading id, and `onPointerDownOutside`/`onInteractOutside` prevented: classic
  dialogs close from their buttons and Esc only. Focus the classic first field in `onOpenAutoFocus` (prevent the
  default). See Settings.tsx and `Conflict` in App.tsx.
- Tabs: Radix Tabs with `forceMount` and `hidden={k !== cur}` on each panel (panels keep typed values), and the classic
  ids passed explicitly (`id`, `aria-controls`, `aria-labelledby`).
- Mounted only while open: a closed menu or dialog's id is absent. Tests check `!$('#more')`, not `.hidden`.

## Markup parity

- Same ids, classes, roles, `aria-*`, `data-*` and element types as `static/index.html` and the classic render
  functions. The CSS and the smoke checks select on them. Where React makes one impossible, change the selector in both
  smoke files and say so in the PR.
- Icons: `<Ico n="name" c="cls" />` (the sprite, inlined in index.html from `src/sprite.svg`). Never Unicode.
- Text: build a run of text as one string (`` {`${n} of ${m} done`} ``), not `{n} of {m} done`. React makes one text
  node per expression, and Chrome lays out each node on its own, so split text renders a fraction of a pixel off the
  classic page (dotted underlines restart too). The visual diff catches it.
- Escaping is React's: never `dangerouslySetInnerHTML` with plan data. Static classic markup with no plan data (the
  Legend body) may be imported as text and inserted.
- Colours and sizes come from app.css tokens; the feature palette `PAL` is the only literal colour list.

## Adding checks

- Model: a case in `test/golden.test.ts`. Load the classic function into the vm context (`classic()`, or slice it from
  its file as `classicExport()` does) and compare canonical output with `toEqual`.
- Behaviour: port the surface's checks from `tests/ui/smoke.mjs` into `tests/ui/smoke-next.mjs` and delete them from its
  "Skipped" list. Use `setv()` for controlled inputs, `!$('#id')` for closed popovers, and space keys sent to Radix
  lists a few ms apart. No globals: drive the DOM, read results through the DOM or `/api`.
- Visual: add a `State` to `STATES` in `tests/visual/shoot.ts` (steps that work on both pages, by shared ids), and
  remove the surface's container from `MASK` once it's ported. Run `bun run shoot -- --only <state>`; a state passes at
  ≤0.1% differing pixels. Look at `<state>-<theme>-<width>-diff.png` (red: different, yellow: sub-pixel shift).

## Port checklist

Done in the foundation: model (core.js model, compute, filters, rows, chains, focus), link routing (links.js), the
downloads (More > JSON, CSV, Jira), store (Undo, autosave, conflicts, soft typing, preferences), shell (rail, app bar,
summary, sample note, toolbar with every menu, Legend, zoom control, full screen, filter summary), Settings (all four
sections, admin lock, cards), the conflict dialog and toasts.

| Surface | Classic sources | Notes |
|---|---|---|
| Map, links, drag, sizes, timeline | `map.js` (renderBoard, row helpers, PAL, renderTimeline), `links.js` (model done), `drag.js`, `sizes.js` (zoom done, step/column/timeline/panel sizes, `fullScreen`'s re-render), `scroll.js`, `actions.js` (moveTo, moveGate, moveRelGate, placeItem, go, reveal, gateRow…), `handlers.js` (board clicks, toggles), `core.js` (DEFS markers) | Biggest surface; `Settings > Reset sizes` (`K.sizes`) must also reset the sizes' state. Row heights and widths feed links.ts |
| Editor drawer and Plan settings | `editor.js`, `handlers.js` (drawer fields, focusin snapshot → `beginEdit`/`soft`), `actions.js` (del, move, arm), `core.js` (panelHd, checkRow, segHtml, sepHandle) | Opens from `v.sel`, `v.selRel`, `v.calOpen`. Outside clicks close it (`wiring.js` outPress) |
| Live sync in Plan settings | `sync.js` (syncSet, syncCheck, syncRun, syncNow, syncPending, Send changes dialog `#syd`) | Needs Import's `buildImport`/`impApply` ported first. Reads integrations like `useIntegrations` |
| Grid | `grid.js` | Each cell editor keeps its own local state (AGENTS.md gotcha) |
| Gantt | `views.js` renderGantt, `map.js` renderTimeline, `scroll.js` | Shares the timeline with the map |
| Releases list and page | `views.js` (renderRelv, relListHtml, openRel (done in actions.ts), relShow, relLeft, relSay, relFlag) | The rail list is done |
| History | `history.js`, `wiring.js` (verOpen, `#vdl` Save version, conflict on 409) | `v.histOpen`; server only |
| Import (CSV, xlsx, Jira) | `import.js`, `#impd` markup | `v.importOpen`; re-import matching (impMatch/impApply) is model code: golden-test it |
| Quick find and shortcuts panel | `find.js` | `v.findOpen` (View > Find an item sets it) |
| Keyboard shortcuts | `handlers.js`, `find.js`, `sizes.js` (Esc exits full screen) | L, T, Ctrl/Cmd Z, Ctrl/Cmd K, `/`, `?`, Esc; ignore keys while typing in a field |
| Toasts | `actions.js` toast | Done (`toast()`); keep using it |
| Re-render on resize | `wiring.js` ResizeObserver on `#views` | Map and Gantt layouts depend on the width |
