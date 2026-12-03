# web/ architecture

How the React app is put together, the rules every surface follows, and where each classic surface landed. Read
`docs/DESIGN.md` for the look and `docs/ARCHITECTURE.md` for the model and the server.

## Layout

```
web/
  index.html            page template: theme script, app.css, <!--sprite--> (filled from src/sprite.svg), #root, app.js
  scripts/build.ts      Bun.build → dist/ (iife app.js, app.css joined from src/styles/); --watch rebuilds on change
  src/
    styles/             every style: radix.css (generated), tokens.css, then one file per part; palette.ts PAL (docs/DESIGN.md)
    main.tsx            createRoot + boot()
    App.tsx             the classic <body>: #app (rail, scrim, main), #dr, #hp, dialogs, #toast
    model/              pure TypeScript, no React, no DOM (golden-tested)
      types.ts          Plan, Item, Link, Computed, ViewCtx…
      core.ts           constants, dates, mk, sample, blank, norm, tkUrl…
      compute.ts        compute, relStats, calc, recalc, fltSet, rowsVisible, selChain, focusSet, helpers
      links.ts          poly, route, fanOut, laneOut, xings, tagAt (shapes frozen: decision 9)
      export.ts         exportText, csv, jiraCsv, csvQ
      items.ts          item actions as plan edits: move, gates, delete, place (actions.js)
      import.ts         CSV/xlsx/Jira parsing, column mapping, re-import matching (import.js)
      sync.ts           Live sync's pull apply and gone list (sync.js syncApply)
    state/
      store.ts          the store: S, C, view state, plans, saving, conflicts, Undo, toasts (toast, toastClear)
      hooks.ts          useStore, usePlan, useComputed, useView
      actions.ts        plan actions shared by surfaces (add, expand, zoom…)
      items.ts          go, reveal and the item actions through mutate()
      releases.ts       relShow, relLeft, relLeftShort
      sizes.ts          panel, column, step and timeline sizes; hscroll.ts sideways scrolling; cell.ts small shared cells
      api.ts            the HTTP API (unchanged paths and shapes), download()
      prefs.ts          every planner.* localStorage key, theme
    ui/                 Icon (the sprite), menus (Radix patterns), back (focus return)
    surfaces/           one file per surface: Rail, Main (app bar, summary, toolbar, tabs), Map (+ mapLayout, mapDrag),
                        Timeline, Grid, Gantt, Releases, Editor (+ ItemEditor, ReleaseEditor, PlanSettings, edparts),
                        PanelEdge, History, Import, Find, Keys, Sync, Settings, Integrations; rowbits holds row pieces
                        the views share
  test/                 golden.test.ts (model, links, items, exports) and import.test.ts (import, sync) against the
                        classic page's model files, frozen in test/classic/ and run in node:vm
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
| View fields kept in the plan (`collapsed`, `msCollapsed`…, VIEW_KEYS in server/config.ts) | `editView((S, C) => { … })` | no | yes, no new rev |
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
  slid inside the window (8 px), flipping up when there's more room above. `.menu` is `position:fixed` in components.css, so
  Radix content always carries `inFlow(…)`, or Radix measures it as 0×0.
- Dialogs: `Dialog.Overlay className="ov" id="…"` wrapping `Dialog.Content className="dlg …"` with `aria-modal`,
  `aria-labelledby` set to the classic heading id, and `onPointerDownOutside`/`onInteractOutside` prevented: classic
  dialogs close from their buttons and Esc only. Focus the classic first field in `onOpenAutoFocus` (prevent the
  default). See Settings.tsx and `Conflict` in App.tsx.
- Tabs: Radix Tabs with `forceMount` and `hidden={k !== cur}` on each panel (panels keep typed values), and the classic
  ids passed explicitly (`id`, `aria-controls`, `aria-labelledby`).
- Mounted only while open: a closed menu or dialog's id is absent. Tests check `!$('#more')`, not `.hidden`.

## Markup parity

- Keep ids, classes, roles, `aria-*`, `data-*` and element types stable: the styles, the smoke test and the visual
  check select on them, and they are what the classic page had. Changing one means changing those selectors too; say so
  in the PR.
- Icons: `<Ico n="name" c="cls" />` (the sprite, inlined in index.html from `src/sprite.svg`). Never Unicode.
- Text: build a run of text as one string (`` {`${n} of ${m} done`} ``), not `{n} of {m} done`. React makes one text
  node per expression, and Chrome lays out each node on its own, so split text renders a fraction of a pixel off the
  classic page (dotted underlines restart too). The visual diff catches it.
- Escaping is React's: never `dangerouslySetInnerHTML` with plan data. Static classic markup with no plan data (the
  Legend body) may be imported as text and inserted.
- Colours and sizes come from styles/tokens.css; the feature palette `PAL` (styles/palette.ts) is the only literal colour list in TS.

## Adding checks

- Model: a case in `test/golden.test.ts`. Load the classic function into the vm context (`classic()`, or slice it from
  its file as `classicExport()` does) and compare canonical output with `toEqual`.
- Deliberate divergences from the classic code, each with its own test instead of a golden comparison:
  - Import and Live sync key lookups by names from the file or tracker (objectives, features, releases, rows) in `Map`s.
    Classic `import.js` uses plain `{}`, so a row named `__proto__` writes onto `Object.prototype`
    (`test/import.test.ts`, "never touch Object.prototype"). Keep any lookup keyed by outside data a `Map`.
- Behaviour: add the check to `tests/ui/smoke.mjs`. Use `typeTo()`/`commit()` for controlled fields, `press()` for page keys, `!$('#id')` for closed popovers, and space
  keys sent to Radix lists a few ms apart. No globals: drive the DOM, read results through the DOM or `/api`.
- Visual: add a `State` to `STATES` in `tests/visual/shoot.ts`. Run `bun run shoot -- --old <reference> --new <this build> --only <state>`; a state passes at
  ≤0.1% differing pixels. Look at `<state>-<theme>-<width>-diff.png` (red: different, yellow: sub-pixel shift).

## Port checklist

Every classic surface was ported (R2) before the classic page was removed (R3). Where each one landed:

| Surface | Classic sources | React |
|---|---|---|
| Shell: rail, app bar, summary, toolbar, menus, Legend, zoom, full screen | `index.html`, `wiring.js`, `handlers.js` | `Rail.tsx`, `Main.tsx`, `ui/menus.tsx` |
| Settings and Integrations | `wiring.js`, `sync.js` (intRender…) | `Settings.tsx`, `Integrations.tsx` |
| Map, links, drags, sizes, timeline | `map.js`, `links.js`, `drag.js`, `sizes.js`, `scroll.js` | `Map.tsx`, `mapLayout.tsx`, `mapDrag.ts`, `Timeline.tsx`, `state/sizes.ts`, `state/hscroll.ts`, `model/links.ts` |
| Editor drawer and Plan settings | `editor.js`, `handlers.js`, `actions.js` | `Editor.tsx`, `ItemEditor.tsx`, `ReleaseEditor.tsx`, `PlanSettings.tsx`, `edparts.tsx`, `PanelEdge.tsx`, `state/items.ts`, `model/items.ts` |
| Live sync and Send changes | `sync.js` | `Sync.tsx` (`LiveSync` in Plan settings, `SyncRunner`), `model/sync.ts` |
| Grid | `grid.js` | `Grid.tsx` |
| Gantt | `views.js` renderGantt, `map.js` renderTimeline | `Gantt.tsx`, `Timeline.tsx` |
| Releases list and page | `views.js` | `Releases.tsx`, `state/releases.ts` |
| History and Save version | `history.js`, `wiring.js` | `History.tsx` |
| Import (CSV, xlsx, Jira, plan files, backups) | `import.js` | `Import.tsx`, `model/import.ts` |
| Quick find and the shortcuts panel | `find.js` | `Find.tsx` |
| Page keys (L, T, Ctrl/Cmd Z, Ctrl/Cmd K, `/`, `?`, Esc) | `handlers.js`, `find.js`, `sizes.js` | `Keys.tsx`; drags cancel on Esc first (capture listeners in `mapDrag.ts` and `Timeline.tsx`) |
| Downloads | `actions.js` | `model/export.ts`, `state/api.ts` download |
| Toasts | `actions.js` toast | `store.ts` `toast`, `toastClear` |
| Re-render on resize | `wiring.js` ResizeObserver | `Map.tsx`, `Gantt.tsx` |

Checks: `tests/ui/smoke.mjs` carries every check the classic page's smoke test had, and `tests/visual/shoot.ts`
covers each surface's states.
