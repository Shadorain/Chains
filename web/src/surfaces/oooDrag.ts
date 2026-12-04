// Moving and resizing an OOO block with the mouse or a pen (#189), shared by every OOO view. A press on a block that
// moves more than DRAG_PX is a drag: the middle moves the block by whole days, keeping its length; a handle moves its
// first or last day, never below one day. The view says which day is under the pointer (dayAt) and whether it is past
// the visible days (edge), so a pause there turns the month. While dragging, `oooDrag` holds the preview the views draw
// and the hint they show; letting go saves through editOoo (the server checks permission, overlaps, the floating
// allowance and the rev), Esc puts the block back, and a saved change gets a toast with Undo. Touch keeps scrolling.
import type { PointerEvent as RPointerEvent } from 'react';
import { dayNum, holidayDates, isoDay, workdays } from '../../../shared/dates';
import { pl } from '../model/core';
import { cell } from '../state/cell';
import { holidayYears, overridesOf } from '../state/holidays';
import { calendar, calPick, editOoo, showCal, type OooEntry } from '../state/ooo';
import { toast } from '../state/store';
import { addMonth, dayRange } from './Ooo';

/** The preview while a block is dragged: its id and new days, the hint, and whether it may not go there. */
export interface BlockDrag { id: number; start: string; end: string; hint: string; bad: boolean }
export const oooDrag = cell<BlockDrag | null>(null);

type Edge = 'move' | 'start' | 'end';
/** The day under a point, and -1 / 1 when the point is before the first or after the last visible day. */
export type DayAt = (x: number, y: number) => { day: string; past: -1 | 0 | 1 } | null;

const DRAG_PX = 6, TURN_MS = 700;

/** Where a drag of `o` from day `from` to day `to` puts it. */
function placed(o: OooEntry, edge: Edge, from: string, to: string): [string, string] {
  const k = dayNum(to)! - dayNum(from)!, s = dayNum(o.start)!, e = dayNum(o.end)!;
  if (edge === 'start') return [isoDay(Math.min(s + k, e)), o.end];
  if (edge === 'end') return [o.start, isoDay(Math.max(e + k, s))];
  return [isoDay(s + k), isoDay(e + k)];
}

/** "Overlaps Dec 15 to Dec 16" when the person has another entry on those days, else ''. */
function clash(o: OooEntry, start: string, end: string): string {
  const x = calendar.get()?.ooo.find(y => y.person_id === o.person_id && y.id !== o.id && y.start <= end && y.end >= start);
  return x ? `Overlaps ${dayRange(x.start < start ? start : x.start, x.end > end ? end : x.end)}` : '';
}

const workText = (a: string, b: string) => pl(workdays(a, b, holidayDates(a, b, overridesOf(holidayYears.get()))), 'working day');

/** Press handler for an editable block. `whose`: "your" or "Alex's", for the toast. */
export function pressBlock(e: RPointerEvent, o: OooEntry, whose: string, dayAt: DayAt): void {
  if (e.button !== 0 || e.pointerType === 'touch') return;
  // The row under the block would start a drag-to-add.
  e.stopPropagation();
  const edge = (e.target as Element).closest<HTMLElement>('[data-edge]')?.dataset.edge as Edge | undefined ?? 'move';
  const x0 = e.clientX, y0 = e.clientY, origin = dayAt(x0, y0)?.day ?? o.start;
  let moved = false, turnT: ReturnType<typeof setTimeout> | undefined, turning = 0;
  const show = (start: string, end: string) => {
    const bad = clash(o, start, end);
    oooDrag.set({ id: o.id, start, end, bad: !!bad, hint: bad || `${dayRange(start, end)} · ${workText(start, end)}` });
  };
  const stop = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up, true);
    window.removeEventListener('keydown', key, true); clearTimeout(turnT);
  };
  const move = (ev: PointerEvent) => {
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < DRAG_PX) return;
    moved = true;
    const at = dayAt(ev.clientX, ev.clientY);
    if (at) show(...placed(o, edge, origin, at.day));
    // Past the visible days: after a pause, the previous or next month (the preview keeps its days).
    const past = at?.past ?? 0;
    if (past !== turning) { clearTimeout(turnT); turning = past; if (past) turnT = setTimeout(turn, TURN_MS) }
  };
  const turn = () => { showCal({ month: addMonth(calPick.get().month, turning) }); turning = 0 };
  const key = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault(); ev.stopPropagation(); stop(); oooDrag.set(null);
  };
  const up = () => {
    stop();
    const pv = oooDrag.get();
    if (!moved) return;
    // The click that follows a drag isn't a click on the block.
    const eat = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault() };
    window.addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', eat, true));
    if (!pv || (pv.start === o.start && pv.end === o.end)) { oooDrag.set(null); return }
    if (pv.bad) { oooDrag.set(null); toast(`${pv.hint}, so it stays where it was.`); return }
    void save(o, pv.start, pv.end, whose);
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up, true); window.addEventListener('keydown', key, true);
}

/** Save the new days; on success offer Undo, on a refusal say why (the grid shows the stored days again). */
async function save(o: OooEntry, start: string, end: string, whose: string) {
  const verb = end !== o.end && start !== o.start && dayNum(end)! - dayNum(start)! === dayNum(o.end)! - dayNum(o.start)! ? 'Moved' : 'Changed';
  try {
    await editOoo(o, { start, end });
    toast(`${verb} ${whose} OOO to ${dayRange(start, end)}`, { label: 'Undo', run: () => void undo(o.id, o.start, o.end) });
  } catch (e) {
    toast((e as Error).message);
  } finally {
    oooDrag.set(null);
  }
}

async function undo(id: number, start: string, end: string) {
  const now = calendar.get()?.ooo.find(x => x.id === id);
  if (!now) { toast('That OOO is no longer on this month, so it can\'t be undone here.'); return }
  try { await editOoo(now, { start, end }) } catch (e) { toast((e as Error).message) }
}

/** dayAt for cells carrying data-date: the Team grid's header cells (columns; `rows` false, any height counts) or the
 * Month view's day boxes (rows of weeks). */
export function dayAtCells(cells: () => HTMLElement[], rows = false): DayAt {
  return (x, y) => {
    const all = cells();
    if (!all.length) return null;
    for (const c of all) {
      const r = c.getBoundingClientRect();
      if (x >= r.left && x < r.right && (!rows || (y >= r.top && y < r.bottom))) return { day: c.dataset.date!, past: 0 };
    }
    const a = all[0]!.getBoundingClientRect(), b = all[all.length - 1]!.getBoundingClientRect();
    if (x < a.left) return { day: all[0]!.dataset.date!, past: -1 };
    if (x >= b.right) return { day: all[all.length - 1]!.dataset.date!, past: 1 };
    return null;
  };
}
