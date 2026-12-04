// Release actions and wording shared by the release page, the map's Releases row and the editor (views.js).
import type { RelStat } from '../model/types';
import { editView, mutate, setView } from './store';

/** Deletes a release; its tasks keep their place and fall back to their feature's release. */
export function delRel(rid: string) {
  mutate(S => { S.releases = S.releases.filter(x => x.id !== rid); S.items.forEach(i => { if (i.rel === rid) i.rel = '' }) });
  setView({ selRel: null });
}

/** Opens the objectives and features holding a release's tasks and the outside tasks they wait on, so each has its own bar on the map. */
export function relShow(id: string) {
  editView((_S, C) => { const x = C.rel.find(x => x.r.id === id); if (x) for (const d of [...x.ids, ...x.up]) for (let p = C.map[C.map[d]!.parent!]; p; p = C.map[p.parent!]) p.collapsed = false });
}
/** What's left to release it (#70): a part per kind with something open, k naming its list in relStats() and t its wording. */
export const relLeft = (x: RelStat) => ([['todo', 'task', 'tasks', 'left in the release'], ['up', 'prerequisite', 'prerequisites', 'outside it'], ['ms', 'milestone', 'milestones', 'not reached'], ['xt', 'external item', 'external items', 'not delivered']] as const)
  .filter(([k]) => x[k].length).map(([k, a, b, w]) => ({ k, t: `${x[k].length} ${x[k].length === 1 ? a : b} ${w}` }));
/** The same in a few words, for its label in the map's Releases row. */
export const relLeftShort = (x: RelStat) => x.todo.length ? `${x.todo.length} left` : x.need.size ? `waiting on ${x.need.size}` : 'ready';
