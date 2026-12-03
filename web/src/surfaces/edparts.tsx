// Small pieces of the editor drawer (editor.js, actions.js, map.js, views.js and core.js helpers it draws with).
import { Children, useEffect, useRef, type ReactNode } from 'react';
import { days, fd, TYPES, tag } from '../model/core';
import { lateHeld, rkTxt, tasksUnder, upOf } from '../model/compute';
import type { Computed, Item, Link, RelStat } from '../model/types';
import { go } from '../state/items';

/** Children with neighbouring strings joined into one, so each run of text is one text node as in the classic markup
 * (web/ARCHITECTURE.md, Markup parity). Falsy parts are dropped. */
export function J(...p: ReactNode[]): ReactNode[] {
  const out: ReactNode[] = [];
  const walk = (x: ReactNode) => {
    if (x == null || x === false || x === true || x === '') return;
    if (Array.isArray(x)) { x.forEach(walk); return }
    if (typeof x === 'string' || typeof x === 'number') { const n = out.length - 1; if (typeof out[n] === 'string') out[n] += String(x); else out.push(String(x)); return }
    out.push(x);
  };
  p.forEach(walk);
  return Children.toArray(out);
}

export const PAL = ['#3673cb', '#038586', '#725abd', '#b64466', '#cd9130', '#3b874a', '#708c34', '#93499e', '#4391b1', '#535c66'];
const PAL0 = ['#2f6fdb', '#0c8599', '#7048e8', '#c2255c', '#f59f00', '#2b8a3e', '#5c940d', '#9c36b5', '#1098ad', '#495057'];
export const palNow = (c: string) => { const i = PAL0.indexOf(c); return i < 0 ? c : PAL[i]! };
export const okc = (v: unknown) => /^#[0-9a-fA-F]{6}$/.test(String(v ?? '')) ? String(v) : '';
export const featsOf = (C: Computed, o: Item) => (C.kids[o.id] || []).filter(f => f.type === 'feat');
export const featDone = (C: Computed, f: Item) => { const ts = tasksUnder(C, f); return ts.length > 0 && ts.every(t => t.status === 'done') };
export const featLate = (C: Computed, f: Item) => tasksUnder(C, f).some(t => C.df[t.id]?.od || C.df[t.id]?.ls);
export const featRisk = (C: Computed, f: Item) => !featLate(C, f) && tasksUnder(C, f).some(t => C.df[t.id]?.rk);

const GLYPH: Record<string, string> = { task: 'dot', ms: 'dia', ext: 'xq' };
export function Glyph({ C, id }: { C: Computed; id: string }) {
  const g = GLYPH[C.map[id]!.type];
  return g ? <span className={`${g} ${C.eff[id]}`}></span> : null;
}
export const nameOf = (C: Computed, d: string) => `${C.lbl[d]} ${C.map[d]!.name}`;
export function Ltag({ l }: { l: Link }) { return <i className={`tp ${l.type}${l.st === 'blocked' ? ' bk' : ''}`} title={TYPES[l.type]}>{tag(l)}</i> }
/** A feature's state as a status dot, so feature rows line up with task rows. */
export function FeatDot({ C, f }: { C: Computed; f: Item }) {
  return <span className={'dot ' + (featDone(C, f) ? 'done' : featLate(C, f) ? 'blocked' : tasksUnder(C, f).some(t => t.status === 'doing' || t.status === 'done') ? 'doing' : '')}></span>;
}
/** An item as a chip (docs/DESIGN.md, Item chip): status shape, ID and name opening it, optional link tag and meta. */
export function ItemChip({ C, d, all, pre, l, meta }: { C: Computed; d: string; all?: boolean; pre?: ReactNode; l?: Link; meta?: ReactNode }) {
  return <span className="irow">{pre ?? (all || C.isP(d) ? <Glyph C={C} id={d} /> : null)}<button className="lnk" data-go={d} onClick={() => go(d)}>{nameOf(C, d)}</button>{l ? <Ltag l={l} /> : null}{meta}</span>;
}
export function CheckRow({ cls, inner, ...input }: { cls: string; inner: ReactNode } & React.InputHTMLAttributes<HTMLInputElement> & Record<`data-${string}`, string>) {
  return <label className={cls}><input type="checkbox" {...input} />{inner}</label>;
}
export function PanelHd({ title, label, onClose }: { title: string; label: string; onClose: () => void }) {
  return <div className="panel-hd"><h2>{title}</h2><button className="btn icon" data-act="close" aria-label={label} title="Close" onClick={onClose}><svg className="ico" aria-hidden="true"><use href="#i-x" /></svg></button></div>;
}

const goBtns = (C: Computed, list: string[], cls: string) => list.map((d, i) => [i ? ', ' : '', <button className={cls} data-go={d} onClick={() => go(d)}>{nameOf(C, d)}</button>]);
/** "Held up by overdue: …" (core.js lateTxt). */
export const lateTxt = (C: Computed, id: string): ReactNode[] => lateHeld(C, id) ? [<br />, <span className="ltc">Held up by overdue:</span>, ' ', goBtns(C, C.lateUp[id]!, 'lnk inl late')] : [];
export const heldBy = (C: Computed, id: string) => [...upOf(C, [id])].filter(d => C.eff[d] === 'blocked');
export const heldTxt = (C: Computed, list: string[]): ReactNode[] => list.length ? [<br />, 'Held up by: ', goBtns(C, list, 'lnk inl bad')] : [];

/** Date flags under an item's dates (map.js dateSay). */
export function DateSay({ C, it }: { C: Computed; it: Item }) {
  const f = C.df[it.id] || {}, l: ReactNode[][] = [];
  if (f.od) l.push([<b className="ltc">{`Overdue by ${days(f.od)}`}</b>, it.type === 'task' ? `: due ${fd(f.due!)}` : '', '.']);
  if (f.ls) l.push([<b className="ltc">Late start:</b>, ` should have started by ${fd(f.sb!)}, ${days(f.ls)} ago.`]);
  if (f.rk) l.push([<b className="ltc">At risk:</b>, ` ${rkTxt(C, f)}.`]);
  if (f.sl) l.push([`Started ${days(f.sl)} after its start-by date.`]);
  if (f.fl) l.push([`Finished ${days(f.fl)} after its due date.`]);
  return l.length ? <p className="dsay">{J(l.map((x, i) => [i ? <br /> : null, x]))}</p> : null;
}
/** What's left to release it (views.js relLeft). */
export const relLeft = (x: RelStat) => ([['todo', 'task', 'tasks', 'left in the release'], ['up', 'prerequisite', 'prerequisites', 'outside it'], ['ms', 'milestone', 'milestones', 'not reached'], ['xt', 'external', 'externals', 'not delivered']] as const)
  .filter(([k]) => x[k].length).map(([k, a, b, w]) => ({ k, t: `${x[k].length} ${x[k].length === 1 ? a : b} ${w}` }));
/** A release's overdue and at-risk lines (views.js relSay). */
export function RelSay({ C, x }: { C: Computed; x: RelStat }) {
  const after = x.after || [], xl = x.xlate || [];
  const why = [after.length ? `${after.map(t => C.lbl[t.id]).join(', ')} ${after.length === 1 ? 'is' : 'are'} due after the release date` : '', xl.length ? `it waits on ${xl.map(d => C.lbl[d]).join(', ')}, expected after the release date` : ''].filter(Boolean).join('; ');
  return <>{x.od ? <p className="dsay"><b className="ltc">{`Overdue by ${days(x.od)}`}</b>.</p> : null}{x.rk ? <p className="dsay"><b className="ltc">At risk:</b>{` ${why}.`}</p> : null}</>;
}

/** An input that commits on the native change event (blur or Enter), as the classic fields with a change handler did.
 * It keeps what's typed until then and shows the plan's value again when it changes or a change is refused. */
export function CommitInput({ value, onCommit, ...rest }: { value: string; onCommit: (v: string, el: HTMLInputElement) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue'> & Record<`data-${string}`, string>) {
  const ref = useRef<HTMLInputElement>(null), cur = useRef(value), cb = useRef(onCommit);
  cur.current = value; cb.current = onCommit;
  useEffect(() => { const el = ref.current!; if (el.value !== value) el.value = value }, [value]);
  useEffect(() => {
    const el = ref.current!;
    el.onchange = () => { cb.current(el.value, el); setTimeout(() => { if (el.isConnected && document.activeElement !== el && el.value !== cur.current) el.value = cur.current }) };
  }, []);
  return <input ref={ref} defaultValue={value} {...rest} />;
}
