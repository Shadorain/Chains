// Item structure edits from actions.js (placeItem, del, move, prioMove's target), pure: they edit S in place and are
// called inside mutate(). Golden-tested against the classic actions.js.
import { prioPut, rowsVisible } from './compute';
import type { Computed, Item, Plan } from './types';

/** Puts item id under parent p (null: top level), just before or after sibling ref, or last when ref is null. Only
 * S.items order and the item's parent change. */
export function placeItem(S: Plan, C: Computed, id: string, p: string | null, ref: string | null, after?: boolean) {
  if (ref === id) return; const it = C.map[id]!; S.items.splice(S.items.indexOf(it), 1); it.parent = p || null;
  S.items.splice(ref ? S.items.indexOf(C.map[ref]!) + (after ? 1 : 0) : S.items.length, 0, it);
}
/** What deleting id removes, and the milestones and externals shown under it that go back to their top section. */
export function delPlan(S: Plan, id: string) {
  const gone = new Set([id]), back = new Set<Item>(); let ch = true;
  while (ch) { ch = false; for (const i of S.items) if (i.parent && gone.has(i.parent) && !gone.has(i.id)) { if (i.type === 'ms' || i.type === 'ext') back.add(i); else { gone.add(i.id); ch = true } } }
  return { gone, back: [...back] };
}
export function delApply(S: Plan, gone: Set<string>, back: Item[]) {
  const ms = back.some(i => i.type === 'ms'), xs = back.some(i => i.type === 'ext');
  back.forEach(i => i.parent = null); if (ms) S.msCollapsed = false; if (xs) S.extCollapsed = false;
  S.items = S.items.filter(i => !gone.has(i.id)); S.items.forEach(i => i.deps = i.deps.filter(l => !gone.has(l.id))); S.prio = S.prio.filter(x => !gone.has(x));
}
/** The sibling a Move up (-1) or down (1) passes, or null at the end. */
export function moveSib(S: Plan, C: Computed, id: string, dir: number) {
  const it = C.map[id]!, sib = S.items.filter(i => i.parent === it.parent && i.type === it.type);
  return sib[sib.indexOf(it) + dir] || null;
}
/** Priority rows: where Move up or down puts the task in S.prio (prioPut's index), or undefined for no move. */
export function prioAt(S: Plan, C: Computed, id: string, dir: number): number | null | undefined {
  const vis = rowsVisible(S, C, { prio: true }).filter(r => r.type === 'task' && C.rank[r.id]).map(r => r.id), p = S.prio.filter(x => C.rank[x]), i = vis.indexOf(id);
  if (!C.rank[id]) return dir > 0 ? undefined : p.length;
  if (i < 0) return undefined;
  if (dir < 0) return i ? p.indexOf(vis[i - 1]!) : undefined;
  return i === vis.length - 1 ? null : p.indexOf(vis[i + 1]!);
}
export { prioPut };
export const gateTxt = (g: number) => g > 0 ? 'the gate after step ' + g : 'the gate before step 1';
export const allowTxt = (mn: number) => mn > 0 ? 'Its links allow ' + gateTxt(mn) : 'Without the pin it would sit at the start';
