// Row pieces shared by the map, Grid, Gantt and release page (map.js row helpers, core.js tkHtml and tipA).
import type { ReactNode } from 'react';
import { days, dn, KIND, LBL, tkKey, tkUrl } from '../model/core';
import { held, lateHeld, tasksUnder } from '../model/compute';
import type { Computed, Item, Plan } from '../model/types';

export const PAL = ['#3673cb', '#038586', '#725abd', '#b64466', '#cd9130', '#3b874a', '#708c34', '#93499e', '#4391b1', '#535c66'];
const PAL0 = ['#2f6fdb', '#0c8599', '#7048e8', '#c2255c', '#f59f00', '#2b8a3e', '#5c940d', '#9c36b5', '#1098ad', '#495057'];
export const palNow = (c: string) => { const i = PAL0.indexOf(c); return i < 0 ? c : PAL[i]! };
export const okc = (v: unknown) => /^#[0-9a-fA-F]{6}$/.test(String(v ?? '')) ? String(v) : '';

/** The feature colour of a row: its own (feature) or its parent feature's. */
export function fcol(C: Computed, n: Item): string | null {
  const f = n.type === 'feat' ? n : n.type === 'obj' ? null : n.parent && C.map[n.parent]?.type === 'feat' ? C.map[n.parent]! : null;
  return f && palNow(okc(f.color));
}
export function Fcs({ C, n }: { C: Computed; n: Item }) {
  const c = fcol(C, n);
  return c ? <i className={'fcs ' + n.type} style={{ background: c }}></i> : null;
}
export const featsOf = (C: Computed, o: Item) => (C.kids[o.id] || []).filter(f => f.type === 'feat');
export const featDone = (C: Computed, f: Item) => { const ts = tasksUnder(C, f); return ts.length > 0 && ts.every(t => t.status === 'done') };
export const featLate = (C: Computed, f: Item) => tasksUnder(C, f).some(t => C.df[t.id]?.od || C.df[t.id]?.ls);
export const featRisk = (C: Computed, f: Item) => !featLate(C, f) && tasksUnder(C, f).some(t => C.df[t.id]?.rk);

/** A row's accessible name: kind, ID, name and state, which the map and Gantt otherwise show only by colour and shape. */
export function rowLbl(C: Computed, n: Item) {
  const ts = n.type === 'obj' || n.type === 'feat' ? tasksUnder(C, n) : null, f = C.df[n.id] || {} as Computed['df'][string];
  return `${KIND[n.type]} ${C.lbl[n.id]} ${n.name || 'Untitled'}: ${ts ? `${ts.filter(t => t.status === 'done').length} of ${ts.length} tasks done` : LBL[C.eff[n.id]!]}${f.od ? `, overdue ${days(f.od)}` : f.ls ? `, late start ${days(f.ls)}` : ''}${f.rk && !f.od ? ', at risk' : ''}${!ts && held(C, n.id) ? ', held up by blocked work' : ''}`;
}

const GLYPH: Record<string, string> = { task: 'dot', ms: 'dia', ext: 'xq' };
/** The status glyph of a task (dot), milestone (diamond) or external (square); nothing for objectives and features.
 *  rich (the map's Work breakdown) adds the held-up marks and a tooltip. */
export function KindGlyph({ C, n, rich }: { C: Computed; n: Item; rich?: boolean }) {
  const g = GLYPH[n.type], ef = C.eff[n.id]!;
  if (!g) return null;
  if (!rich) return <span className={`${g} ${ef}`}></span>;
  const lh = n.type === 'task' && lateHeld(C, n.id);
  return <span className={`${g} ${ef}${lh ? ' lchain' : ''}${n.type !== 'ext' && held(C, n.id) ? ' chain' : ''}`} title={`${LBL[ef]}${lh ? ', held up by overdue work' : ''}`}></span>;
}

/** The dates an item shows on the timeline (a group: its tasks'). */
export function tlDates(C: Computed, n: Item): number[] {
  const ok = (v: number | null): v is number => v !== null;
  if (n.type === 'task') return [n.startBy, n.startedOn, n.due, n.doneOn].map(dn).filter(ok);
  if (n.type === 'ms') return [dn(n.due)].filter(ok);
  if (n.type === 'ext') return [n.due, n.doneOn].map(dn).filter(ok);
  if (n.type === 'feat' || n.type === 'obj') return tasksUnder(C, n).flatMap(t => tlDates(C, t));
  return [];
}

/** core.js tipA: the same text as tooltip and accessible name. */
export const tipA = (t: string) => ({ title: t, 'aria-label': t });

/** core.js tkHtml: a ticket key as a link that opens in a new tab when the item has a ticket address. */
export function Tk({ S, it, cls, children }: { S: Plan; it: Item; cls?: string; children: ReactNode }) {
  const u = tkUrl(S, it);
  if (u) return <a className={'tkl' + (cls ? ' ' + cls : '')} href={u} target="_blank" rel="noopener noreferrer" title={`Open ${tkKey(it)} in a new tab`}>{children}</a>;
  return cls ? <span className={cls}>{children}</span> : <>{children}</>;
}

/** editor.js featDot: a feature's state as a status dot, so feature rows line up with task rows in item lists. */
export function FeatDot({ C, f }: { C: Computed; f: Item }) {
  return <span className={'dot ' + (featDone(C, f) ? 'done' : featLate(C, f) ? 'blocked' : tasksUnder(C, f).some(t => t.status === 'doing' || t.status === 'done') ? 'doing' : '')}></span>;
}
/** editor.js itemChip: an item's status shape (milestones and externals, or every kind with all; pre replaces it), then its ID and name opening it. */
export function ItemChip({ C, d, all, pre }: { C: Computed; d: string; all?: boolean; pre?: ReactNode }) {
  const n = C.map[d]!;
  return <span className="irow">{pre ?? (all || C.isP(d) ? <KindGlyph C={C} n={n} /> : null)}<button className="lnk" data-go={d}>{`${C.lbl[d]} ${n.name}`}</button></span>;
}
