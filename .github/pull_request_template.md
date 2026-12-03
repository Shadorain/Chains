## What changed

<!-- Plain language: what the owner will see or be able to do now. -->

Closes #

## How to try it

1. `bun install`, then `bun run dev` (or a built binary: `./dist/relyk-chains-linux-x64 --port 8090 --data .data-dev`)
2. *More* > *New sample plan*
3. <!-- steps -->

## Screenshots

<!-- Required for anything visual. Light mode at least; dark mode if colors changed. -->

## Checklist

- [ ] `bun run test`, `bun run typecheck` and `bun run lint` pass (no new `eslint-disable` without a reason)
- [ ] `python3 -m unittest discover -s tests` passes (the API contract suite)
- [ ] `cd tests/ui && npm test` passes (and covers the new behavior)
- [ ] Visual change: `tests/visual/shoot.ts` against the previous build shows only the intended differences
- [ ] Checked Map, Grid and Gantt, light and dark, and a narrow window
- [ ] Components changed: clicked through in `bun run dev` (StrictMode) with an empty console
- [ ] No new runtime packages (beyond react, react-dom and Radix), CDN links or outside network calls
- [ ] Old plans and data folders still load (any new field is optional and defaulted in `norm()`); the API is unchanged unless this PR says so
- [ ] Nothing in `data/` was touched or committed
- [ ] Docs updated if behavior or structure changed (AGENTS.md, docs/)
