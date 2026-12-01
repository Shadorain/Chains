# Backlog

Each item is written so it can be pasted into a GitHub issue as is. Suggested
order is top to bottom. Finished items move to "Done" at the end.

Several items change the same areas (toolbar, map) in `static/js/board.js`, so
run them one at a time or rebase often.

---

## 6. Re-import from Jira by key (update, don't duplicate)

**Do:**
- When importing CSV or XLSX, match rows to existing items by ticket key.
- Matched rows update status, dates, owner, parent and links. Unmatched keys
  become new items. Existing items not in the file are left alone.
- Show a preview before applying, for example "12 updated, 3 new, 40
  unchanged", with an expandable list of what changes.
- Apply the whole import as one `mut()`, so it is one Undo step and one
  version.
- Mapping stays the same: epics become features, stories and tasks become
  tasks, "Blocks" links become FS dependencies.

**Done when:** importing the same export twice changes nothing the second
time, and an edited export updates only what changed.

---

## Ideas not yet scheduled

- Owner and team filters, plus a "My work" view (building on the status
  filter).
- PI and iteration fields, with filtering and grouping.
- Export the map as PNG or PDF for briefings.
- Quick find (Ctrl/Cmd+K) to jump to an item by name or key.
- Automatic daily backup of `planner.db` into `data/backups/`, keeping the
  last 14.
- Live read-only Jira sync through `server.py` (`urllib`, Personal Access
  Token). It needs security sign-off on the target network first.

---

## Done

- **Status filter on all three views** (Nov 2026). Filter menu, presets, a
  "Showing X of Y" summary, closed-up empty steps on the map, and the open
  item kept visible.
- **Split `index.html` into a few files** (Nov 2026). Styles in
  `static/app.css`, the script in classic `<script src>` files under
  `static/js/`. No visible change.
- **One toolbar row above the view, a single Add menu, and a Releases tab**
  (Nov 2026). The toolbar sits directly above the active view and scrolls
  sideways instead of wrapping; *Add ▾* replaces the four add buttons and
  works with the keyboard. Releases moved off the plan page into their own
  tab, with a page per release, linked from the sidebar.
- **Done work shows translucent green on the map** (Nov 2026). Done task
  bars are a see-through green tint with a green outline and dark text (light
  mode) or light text (dark mode); the status dot next to a done task is solid
  green everywhere it appears, and the legend matches.
- **Milestones and externals can be dragged to any gate** (Nov 2026). Drag
  a milestone diamond or external square sideways on the map, or use
  *Earlier gate* / *Later gate* in its editor. The drop pins it (`gate`);
  what waits on it moves along. Dropping it earlier than its links allow
  snaps it to the earliest valid gate and says which link holds it. *Reset to
  auto* clears the pin.
- **Full screen and zoom for the dependency map** (Nov 2026). *Full screen*
  in the toolbar hides the sidebar, header, tallies and legend and uses the
  browser's full screen when it can; Esc exits. The map zooms from 50% to
  200% with the `−`/`%`/`+` buttons, Ctrl/Cmd + wheel or a trackpad pinch,
  around the cursor. The map is redrawn at each zoom, so it stays sharp and
  drag still lands on the right step. The zoom level is remembered per
  viewer. The embedded timeline keeps its own Days/Weeks/Months scale.
- **Draw dependencies on the map by dragging** (Nov 2026). Hovering a
  task bar, milestone or external shows a circle on its start and end edge.
  Drag one onto another item to link them; the two edges give the type (end
  → start FS, start → start SS, end → end FF, start → end SF), shown on the
  drop edge while dragging. Loops and duplicates are refused; Esc cancels.
  The new link opens in the editor to set its type and lag.
- **Drag empty map space to pan the dependency map** (Nov 2026). Press on
  empty space in the map and drag to move the view both ways at once; the
  step header and Work breakdown column stay pinned. Bars, markers, link tags
  and handles keep their own drag and click, and a click without movement
  still closes the editor. Hold Space to pan from anywhere, bars included.
  Mouse and trackpad only; touch keeps scrolling natively.
- **Milestones and externals can be shown under an objective or feature**
  (Nov 2026). *Show under* in their editor puts the row under an objective
  (feature level) or a feature (task level) in the map, grid and Gantt. It
  only moves the row: links, steps, dates and tallies don't change. A
  collapsed objective or feature shows their markers on its row; deleting it
  moves them back to the top section. Dragging their rows (#19) reorders
  them among their siblings only; moving one to another group is *Show under*.
- **Drag to resize the Work breakdown column** (Nov 2026). Drag the divider
  between the Work breakdown column and *Step 1* on the map (or focus it and
  use the Left/Right arrow keys) to make the column narrower or wider;
  double-click resets it. Limits are 120px and 60% of the map's visible
  width. When narrow, owners and release pills hide so names keep the room.
  The width is remembered per viewer, scales with the zoom and is not saved
  in the plan.
- **Legend opens from the toolbar** (Nov 2026). *Legend* in the toolbar
  opens a panel over the view, also in full screen; Esc or a click outside
  closes it. Short sections (task status, dates and risk, links and link
  states, milestones and externals, map extras, timeline and Gantt) each
  draw their swatches with the views' own classes, plus "How it works"
  bullets. It shows only what the current view draws. The bottom-of-page
  legend and the timeline's own key strip are gone.
- **Drag rows to reorder the Work breakdown** (Nov 2026). On the map, drag a
  row up or down by its label (a ⋮⋮ grip shows on hover); a line and a hint
  ("Move to after 1.2.3") show where it lands, the map scrolls at the edges
  and Esc cancels. Features carry their tasks, objectives their features and
  tasks. A task can land in another feature and a feature in another
  objective; milestones and externals reorder within their own group. Steps
  and links don't change; one drop is one Undo. *Move up* / *Move down* in the
  editor still work.
- **Ticket keys become links** (Nov 2026). *Plan settings* > *Ticket link
  address* (for example `https://jira.example/browse/`) turns every ticket
  key into a link to that address plus the key, opening in a new tab: in the
  editor, the Grid's Ticket column and the map's row labels. Each item with a
  ticket field also has an optional *Link override* holding a full URL.
  External items use *Their ticket or link* the same way. Only `http(s)`
  addresses become links; with no address, keys stay plain text.
- **Click outside the editor to close it** (Dec 2026, #42). A click anywhere
  outside the editor, *Plan settings*, *History* or *System settings* closes
  it and still does its own job (a toolbar button runs, a tab switches, a
  plan opens). Clicking another item switches the editor to it; clicking the
  open item again closes it. Typing in progress is kept and can be undone.
  Clicks inside the panel or a dialog, the end of a drag or text selection,
  and keyboard focus moving out leave it open.
- **The views scroll with the page** (Dec 2026, #51). Map, Grid and Gantt
  no longer sit in their own scroll box: the page scrolls up and down, and
  the app bar, toolbar and the view's header row stay at the top. Sideways
  scrolling stays inside the view (trackpad, Shift+wheel, panning, touch
  swipes, or a scrollbar kept at the bottom of the window), with the Work
  breakdown column pinned. The map's timeline shows all its rows.
- **Timeline above the Releases row, resizable** (Dec 2026, #52). On the
  map, the Timeline sits right under the step numbers and above the
  Releases row, and both stay pinned at the top while scrolling. Drag the
  open timeline's bottom edge to make it taller or shorter (or focus the
  edge and press Up/Down); double-click resets it. The height is kept per
  browser, never in the plan. The Gantt is unchanged.
- **Resize each step on its own; fixed-size, key-only task boxes** (Dec
  2026, #53). Dragging a step header's right edge resizes just that step,
  with no maximum, and the width is saved with the plan (one Undo per drag);
  Shift+drag resizes every step without its own width, a double-click resets
  a step and *Plan settings* > *Reset step widths* resets all. *Plan
  settings* > *Task box width* can fix every task bar's width, at the start
  of its step, so a widened step leaves free room where lines spread out and
  can be nudged. *Task box shows* > *Ticket key only* shows just the key (or
  the ID) on map task bars.
- **A progress bar and only the problems that need attention** (Dec 2026,
  #47). The row of tally boxes above the views is now one line: a bar split
  by task status with "N of M tasks done · %", the milestones and externals
  counts in muted text when there's room, and a chip for each problem that
  isn't zero (blocked, late, at risk, link conflicts, blocked links,
  externals not delivered when any are overdue or at risk), or "Nothing
  blocked or late". Bar parts and chips highlight their items on the map.
  The status date moved to an *As of* button in the header. On phones the
  chips fold behind a "N need attention" button.
