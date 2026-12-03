# Backlog

Each item is written so it can be pasted into a GitHub issue as is. Suggested
order is top to bottom. Finished items move to "Done" at the end.

Several items change the same areas (toolbar, map) in the map and toolbar surfaces (`web/src/surfaces/Map.tsx`, `Main.tsx`), so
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
- Live read-only Jira sync through `server.py` (`urllib`, Personal Access
  Token). It needs security sign-off on the target network first.

---

## Done

- **Status filter on all three views** (Nov 2026): presets, "Showing X of Y",
  closed-up empty steps, open item kept visible.
- **Split `index.html`** (Nov 2026): `static/app.css` plus classic scripts in
  `static/js/`.
- **One toolbar row, one Add menu, a Releases tab** (Nov 2026), with a page
  per release linked from the sidebar.
- **Done work is translucent green on the map** (Nov 2026).
- **Milestones and externals drag to any gate** (Nov 2026), snapping to the
  earliest valid one; *Reset to auto* clears the pin.
- **Full screen and 50–200% zoom for the map** (Nov 2026), zoom remembered
  per viewer.
- **Draw links on the map by dragging edge handles** (Nov 2026); the edges
  give the link type.
- **Drag empty map space to pan** (Nov 2026); hold Space to pan from anywhere.
- **Milestones and externals can show under an objective or feature**
  (Nov 2026), display only.
- **Resizable Work breakdown column** (Nov 2026), per viewer.
- **Legend opens from the toolbar** (Nov 2026), showing only the current
  view's marks.
- **Drag rows to reorder the Work breakdown** (Nov 2026); one drop is one Undo.
- **Ticket keys become links** (Nov 2026) via *Ticket link address* or a
  per-item *Link override*.
- **Click outside the editor to close it** (Dec 2026, #42).
- **The views scroll with the page** (Dec 2026, #51); only sideways scrolling
  is the view's own.
- **Timeline above the Releases row, resizable** (Dec 2026, #52).
- **Per-step widths; fixed-size, key-only task boxes** (Dec 2026, #53).
- **Progress bar plus only the problems that need attention** (Dec 2026,
  #47); *As of* moved to the header.
- **Quick find** (Dec 2026): Ctrl/Cmd+K or `/` jumps to any item or release;
  `?` lists shortcuts.
- **Automatic daily backup** (Dec 2026) of `planner.db` into
  `data/backups/`, keeping 14 (`--backups`).
