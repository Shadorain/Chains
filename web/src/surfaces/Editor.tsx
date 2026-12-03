// The editor drawer, aside#dr: an item's editor (every kind), a release's editor, or Plan settings. Ported from
// editor.js (renderDrawer, calForm, mapSet, depBlock, depCard, pickList, closeEditor, edBack), the drawer handlers in
// handlers.js, actions.js (moveRow, gateRow, relGateRow, underRow) and the outside click in wiring.js.
import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { clampLag, days, fd, dn, KIND, LBL, lagTxt, link, okd, okUrl, RST, tkKey, tkUrl, todayIso, TWMAX, TWMIN, TYPES, XS } from '../model/core';
import { downOf, held, linkState, prioPut, rkTxt, tasksUnder } from '../model/compute';
import type { Computed, Item, Link, Plan, Release, RelStat } from '../model/types';
import { api } from '../state/api';
import { usePlan, useStore, useView } from '../state/hooks';
import { del, edLk, go, move, moveGate, moveRelGate, moveTo, placeItem, prioMove, gateTxt, allowTxt } from '../state/items';
import { K, LS } from '../state/prefs';
import { beginEdit, dtFmt, mutate, setView, soft, store, type ViewState } from '../state/store';
import { addItem } from '../state/actions';
import { Ico } from '../ui/Icon';
import { CheckRow, CommitInput, DateSay, FeatDot, featDone, featLate, featRisk, featsOf, Glyph, heldBy, heldTxt, ItemChip, J, lateTxt, nameOf, okc, PAL, palNow, PanelHd, RelSay, relLeft } from './edparts';

// ------------------------------------------------------------------ open, close, focus return
/** Opens Plan settings; k scrolls a Live sync row into view. */
export function openCal(k?: number | null) {
  setView({ calOpen: true, sel: null, selRel: null, histOpen: false });
  if (k) requestAnimationFrame(() => document.getElementById('srow-' + k)?.scrollIntoView({ block: 'nearest' }));
}
/** Set by closeEditor() when it blurred a field in the editor, so focus still goes back once it closes. */
let backNext = false;
/** Closes the editor. A field in focus is blurred first, so its change handler commits it before the drawer empties. */
export function closeEditor() {
  const a = document.activeElement as HTMLElement | null, dr = document.getElementById('dr');
  if (a && dr && a !== dr && dr.contains(a)) { a.blur(); backNext = true }
  setView({ sel: null, selRel: null, calOpen: false });
}
/** Focus goes back to where the editor was opened from (editor.js edBack). */
function edBack(v: ViewState, id: string | null, rid: string | null, cal: boolean) {
  const q = (s: string) => document.querySelector<HTMLElement>(s);
  const el = id ? (v.view === 'gantt' ? q(`#ganttv .tll[data-id="${id}"]`) : v.view === 'grid' ? q('#gridv') : v.view === 'map' ? q(`#grid .lr[data-id="${id}"]`) : null)
    : rid ? (v.view === 'map' && q(`#grid .rmk[data-rmk="${rid}"]`)) || (v.view === 'rel' && q('#relv [data-act="rel-edit"]')) || q(`#rail-rel-l [data-rp="${rid}"]`) : cal ? q('#more-btn') : null;
  if (el && !el.closest('[hidden]')) el.focus({ preventScroll: true });
}
/** An action button that a re-render disabled (Move up at the top…) hands focus to its pair. */
const PAIR: Record<string, string> = { up: 'down', down: 'up', mvl: 'mvr', mvr: 'mvl', 'rg-l': 'rg-r', 'rg-r': 'rg-l' };
function pairFocus(b: HTMLButtonElement) {
  setTimeout(() => { if (b.disabled && document.activeElement !== b) document.querySelector<HTMLElement>(`#dr [data-act="${PAIR[b.dataset.act!]}"]`)?.focus() });
}

/** A click outside the panels closes the editor and History (wiring.js outPress): a primary press and release that
 * didn't move, on the page, not in a panel or dialog. Keyboard clicks have no press and leave them open. */
function useOutsideClose() {
  useEffect(() => {
    let press: { x: number; y: number } | null = null;
    const inPanel = (t: Element) => !t.isConnected || !!t.closest('#dr,#hp,.drh,.ov,.lnh,.hsb,[role=dialog]');
    const sig = () => { const v = store.get().v; return [v.sel, v.selRel, v.calOpen, v.histOpen].join() };
    const down = (e: PointerEvent) => { press = e.button === 0 && e.isPrimary !== false && !inPanel(e.target as Element) ? { x: e.clientX, y: e.clientY } : null };
    const up = () => setTimeout(() => { press = null }, 0), cancel = () => { press = null };
    const click = (e: MouseEvent) => {
      const p = press; press = null; const v = store.get().v;
      if (!p || !(v.sel || v.selRel || v.calOpen || v.histOpen) || inPanel(e.target as Element) || Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) > 6) return;
      const k = sig();
      setTimeout(() => { if (sig() !== k) return; const v = store.get().v; if (v.sel || v.selRel || v.calOpen) closeEditor(); if (store.get().v.histOpen) setView({ histOpen: false }) }, 0);
    };
    document.addEventListener('pointerdown', down, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', cancel, true); document.addEventListener('click', click, true);
    return () => { document.removeEventListener('pointerdown', down, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', cancel, true); document.removeEventListener('click', click, true) };
  }, []);
}

// ------------------------------------------------------------------ sections (decision 40)
let edSec: Record<string, boolean> | null = null;
const edSecs = () => { if (!edSec) { try { edSec = JSON.parse(LS.get(K.edsec) || '{}') || {} } catch { edSec = {} } } return edSec! };
const edOpen = (k: string) => k === 'more' ? LS.get(K.edmore) === '1' : !!edSecs()[k];
/** A collapsed section, open or closed per viewer; its summary names what is set inside. */
function EdBox({ k, title, say, children }: { k: string; title: string; say?: string | false | 0; children: ReactNode }) {
  const [open, setOpen] = useState(() => edOpen(k));
  const toggle = (e: React.SyntheticEvent<HTMLDetailsElement>) => {
    const o = e.currentTarget.open; if (o === open) return; setOpen(o);
    if (k === 'more') LS.set(K.edmore, o ? '1' : '0'); else { edSecs()[k] = o; LS.set(K.edsec, JSON.stringify(edSec)) }
  };
  return <details className="more" data-sec={k} id={k === 'more' ? 'ed-more' : undefined} open={open} onToggle={toggle}>
    <summary><Ico n="chev-right" c="cv" /><span className="edl">{title}</span>{say ? <>{' '}<span className="muted">{'· ' + say}</span></> : null}</summary>{children}
  </details>;
}

/** Item change history (history.js): loads when opened. */
function ItemHistory({ id }: { id: string }) {
  const cur = useStore(s => s.cur), [body, setBody] = useState<ReactNode>(<p className="muted">Loading…</p>);
  const toggle = async (e: React.SyntheticEvent<HTMLDetailsElement>) => {
    if (!e.currentTarget.open || !cur) return;
    try {
      const cs = await api<{ user?: string; ts: number; field: string; old?: string; new?: string }[]>('GET', `/api/plans/${encodeURIComponent(cur.id)}/changes?item=${encodeURIComponent(id)}&limit=100`);
      setBody(cs.length ? cs.map((c, i) => <div key={i} className="hc"><div className="hcm"><b>{c.user || ''}</b>{' '}<span className="muted">{dtFmt(c.ts)}</span></div>
        <div>{(c.old || c.new) && !['Created', 'Deleted', 'Plan created'].includes(c.field) ? <>{c.field + ' '}<span className="hold">{c.old || 'empty'}</span>{' '}<Ico n="chev-right" c="harr" />{' '}<span className="hnew">{c.new || 'empty'}</span></> : c.field}</div></div>) : <p className="muted">No changes recorded yet.</p>);
    } catch (err) { setBody(<p className="muted">{(err as Error).message}</p>) }
  };
  return <details className="more" data-ih={id} onToggle={toggle}><summary><Ico n="chev-right" c="cv" />Change history</summary><div className="ihl">{body}</div></details>;
}

// ------------------------------------------------------------------ fields
const isoOk = (v: string) => /^\d{4}-\d\d-\d\d$/.test(v) && +v.slice(0, 4) >= 1900 && +v.slice(0, 4) <= 2200;
const itm = (S: Plan, id: string) => S.items.find(i => i.id === id);
type Str<T> = { [K in keyof T]-?: T[K] extends string ? K : never }[keyof T];
/** A text field typed straight into the item: one Undo step per visit (beginEdit + soft). */
function F({ it, f, id, ...rest }: { it: Item; f: Exclude<Str<Item>, 'type' | 'id'>; id: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <input id={id} data-f={f} value={it[f]} onFocus={beginEdit} onChange={e => { const v = e.target.value; soft(S => { const o = itm(S, it.id); if (o) o[f] = v }) }} {...rest} />;
}
/** A date field. Chrome reports half-typed years while typing, so only a full plausible date (or blank) is taken, and
 * the field is uncontrolled so a refused value doesn't reset its segments mid-typing. */
function DateIn({ value, set, ...rest }: { value: string; set: (S: Plan, v: string) => void } & React.InputHTMLAttributes<HTMLInputElement> & Record<`data-${string}`, string>) {
  return <CommitInput type="date" value={value} onFocus={beginEdit} onChange={e => { const v = e.currentTarget.value; if ((!v || isoOk(v)) && v !== value) soft(S => set(S, v)) }}
    onBlur={e => { const el = e.currentTarget; if (el.value && !isoOk(el.value)) el.value = value }} onCommit={() => {}} {...rest} />;
}
const opt = (v: string, l: string) => <option key={v} value={v}>{l}</option>;

// ------------------------------------------------------------------ links
function sayLink(C: Computed, n: Item, l: Link) {
  const me = C.lbl[n.id], it = C.lbl[l.id], lg = l.lag ? `, ${l.lag > 0 ? 'plus' : 'minus'} ${Math.abs(l.lag)} ${Math.abs(l.lag) === 1 ? 'step' : 'steps'}` : '', pv = C.isX(l.id) ? 'is delivered' : l.type[0] === 'S' ? 'has started' : 'finishes';
  if (n.type === 'ms') return `${me} is reached only after ${it} ${pv}${lg}.`;
  if (n.type === 'ext') return `${me} can be delivered only after ${it} ${pv}${lg}.`;
  const v = l.type[1] === 'S' ? 'starts' + (l.type[0] === 'S' && !C.isX(l.id) ? ' once' : ' after') : 'can finish only ' + (l.type[0] === 'S' && !C.isX(l.id) ? 'once' : 'after');
  return `${n.type === 'feat' ? 'Every task in ' + me : me} ${v} ${it} ${pv}${lg}.`;
}
const linkOf = (S: Plan, n: string, d: string) => itm(S, n)?.deps.find(x => x.id === d);
/** A link as one row (its item, type tag, state, edit and remove); type, lag, status and note open under it on Edit. */
function DepCard({ C, n, l, bump }: { C: Computed; n: Item; l: Link; bump: () => void }) {
  const s = linkState(C, l), bk = l.st === 'blocked', id = l.id, on = edLk.has(n.id + '>' + id), name = C.lbl[id];
  const setL = (f: 'type' | 'st' | 'lag', v: string) => mutate(S => { const x = linkOf(S, n.id, id); if (!x) return; if (f === 'lag') x.lag = clampLag(v); else x[f] = v });
  return <div className={`dep ${l.type}${bk ? ' bk' : ''}`} id={'dep-' + id}>
    <div className="dtop"><Glyph C={C} id={id} /><button className="lnk" data-go={id} onClick={() => go(id)}>{nameOf(C, id)}</button><i className={`tp ${l.type}${bk ? ' bk' : ''}`}>{l.type + lagTxt(l)}</i><span className={'dst ' + s.toLowerCase()}>{s}</span>
      <button className="btn icon sm dlk" id={'dlo-' + id} data-lko={id} aria-expanded={on} aria-controls={'dlk-' + id} aria-label={`Edit the link to ${name}`} title="Type, lag, status and note" onClick={e => { const k = n.id + '>' + id; if (!edLk.delete(k)) edLk.add(k); e.currentTarget.focus(); bump() }}><Ico n="chev-down" c="cv" /></button>
      <button className="btn icon sm danger" data-rmdep={id} aria-label={`Remove link to ${name}`} title="Remove link" onClick={() => mutate(S => { const o = itm(S, n.id); if (o) o.deps = o.deps.filter(x => x.id !== id) })}><Ico n="x" /></button></div>
    {!on && l.note ? <p className="dnote">{l.note}</p> : null}
    <div className="dbody" id={'dlk-' + id} hidden={!on}>
      <div className="drow"><label>Type<select id={'lt-' + id} data-lk={id} data-lf="type" value={l.type} onChange={e => setL('type', e.target.value)}>{Object.entries(TYPES).map(([k, v]) => opt(k, `${k}: ${v}`))}</select></label>
        <label>Lag<CommitInput id={'lg-' + id} data-lk={id} data-lf="lag" type="number" min="-9" max="9" step="1" inputMode="numeric" value={String(l.lag)} onCommit={v => setL('lag', v)} /></label>
        <label>Link status<select id={'ls-' + id} data-lk={id} data-lf="st" value={bk ? 'blocked' : 'auto'} onChange={e => setL('st', e.target.value)}><option value="auto">Automatic</option><option value="blocked">Blocked</option></select></label></div>
      <p className="dsay">{sayLink(C, n, l)}</p>
      <label className="field">Note<input id={'ln-' + id} data-lk={id} data-lf="note" value={l.note} placeholder={bk ? 'What is blocking this handoff?' : 'Handoff details, ticket link'} onFocus={beginEdit} onChange={e => { const v = e.target.value; soft(S => { const x = linkOf(S, n.id, id); if (x) x.note = v }) }} /></label>
      {l.nudge ? <p className="hint">{'Line position: adjusted · '}<button className="lnk inl" data-unnudge={id} aria-label={`Reset the line position of the link to ${name}`} onClick={() => mutate(S => { const x = linkOf(S, n.id, id); if (x) delete x.nudge })}>Reset</button></p> : null}
    </div>
  </div>;
}
function PickList({ C, it, q }: { C: Computed; it: Item; q: string }) {
  const base = it.type === 'feat' ? tasksUnder(C, it).map(t => t.id) : [it.id], bs = new Set(base), down = downOf(C, base), ql = q.trim().toLowerCase();
  const list = [...C.mss, ...C.exts, ...C.order].filter(t => t.id !== it.id && !bs.has(t.id) && (!ql || (C.lbl[t.id] + ' ' + C.code[t.id] + ' ' + t.name).toLowerCase().includes(ql)));
  if (!list.length) return <p className="empty">Nothing matches.</p>;
  return <>{list.map(t => {
    const loop = down.has(t.id);
    return <CheckRow key={t.id} cls={`pk${loop ? ' off' : ''}`} data-dep={t.id} checked={it.deps.some(l => l.id === t.id)} disabled={loop}
      onChange={e => { const on = e.target.checked; mutate(S => { const o = itm(S, it.id)!; o.deps = on ? [...o.deps, link(t.id)] : o.deps.filter(x => x.id !== t.id) }) }}
      inner={<><span className="cd">{C.lbl[t.id]}</span><span className="nm">{t.name}</span>{loop ? <em>would loop</em> : null}</>} />;
  })}</>;
}
/** The item whose Add link picker is open (editor.js edPick). */
let edPick: string | null = null;
/** Links in, as rows, then Add link (the search picker, which also unticks links), then links out. */
function DepBlock({ C, it, title, say }: { C: Computed; it: Item; title: string; say?: string }) {
  const [, bump] = useReducer((n: number) => n + 1, 0), [q, setQ] = useState(''), pickRef = useRef<HTMLButtonElement>(null), qRef = useRef<HTMLInputElement>(null), focusQ = useRef<boolean | null>(null);
  const ls = C.own(it), inh = it.type === 'task' ? C.links(it).filter(l => !it.deps.includes(l)) : [], out = C.succL[it.id] || [], on = edPick === it.id;
  useLayoutEffect(() => { if (focusQ.current === null) return; (focusQ.current ? qRef.current : pickRef.current)?.focus(); focusQ.current = null });
  return <>
    <h3>{title + ' '}<span>{ls.length}</span></h3>{say && ls.length ? <p className="hint">{say}</p> : null}
    <div className="ilist">{ls.map(l => <DepCard key={l.id} C={C} n={it} l={l} bump={bump} />)}{!ls.length && !inh.length ? <p className="muted">None yet.</p> : null}</div>
    {inh.length ? <><p className="hint">{`From feature ${C.lbl[it.parent!]} (edit there):`}</p><div className="ilist">{inh.map(l => <ItemChip key={l.id} C={C} d={l.id} all l={l} />)}</div></> : null}
    <div className="btns"><button className="btn sm" id="f-pick" data-act="pick" ref={pickRef} aria-expanded={on} aria-controls={on ? 'pickw' : undefined} onClick={() => { edPick = on ? null : it.id; setQ(''); focusQ.current = !on; bump() }}><Ico n={on ? 'chev-up' : 'plus'} />{on ? 'Close link search' : 'Add link'}</button></div>
    {on ? <div id="pickw" className="pickw"><span className="srch"><Ico n="search" /><input id="f-q" ref={qRef} type="search" aria-label="Find a task, milestone or external item to link" placeholder="Search tasks, milestones, external" value={q} autoComplete="off" onChange={e => setQ(e.target.value)} /></span><div id="pick" className="pick"><PickList C={C} it={it} q={q} /></div><p className="hint">Tick to link, untick to remove. New links start as FS.</p></div> : null}
    {it.type === 'feat' ? null : <><h3>{'Unlocks '}<span>{out.length}</span></h3><div className="ilist">{out.length ? out.map(({ n, l }) => <ItemChip key={n.id} C={C} d={n.id} all l={l} />) : <p className="muted">Nothing waits on this yet.</p>}</div></>}
  </>;
}

// ------------------------------------------------------------------ step and gate rows (actions.js)
const act = (a: string, fn: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => { const b = e.currentTarget; fn(); if (PAIR[a]) pairFocus(b) };
function MoveRow({ C, it }: { C: Computed; it: Item }) {
  const s = C.step[it.id]!, mn = C.minOf(it.id), pin = !!it.earliest && it.earliest > mn;
  return <div className="btns"><button className="btn" data-act="mvl" disabled={s <= mn} onClick={act('mvl', () => moveTo(it.id, s - 1))}>Earlier step</button><button className="btn" data-act="mvr" onClick={act('mvr', () => moveTo(it.id, s + 1))}>Later step</button>{pin ? <button className="btn" data-act="unpin" onClick={() => moveTo(it.id, mn)}>Unpin</button> : null}<span className="muted">{pin ? `Pinned. Its links allow step ${mn}.` : s <= mn && mn > 1 ? `Earliest its links allow: step ${mn}.` : 'Or drag its bar on the board.'}</span></div>;
}
function GateRow({ C, it }: { C: Computed; it: Item }) {
  const g = C.step[it.id]!, mn = C.minOf(it.id), p = it.gate;
  return <div className="btns"><button className="btn" data-act="mvl" disabled={g <= mn} onClick={act('mvl', () => moveGate(it.id, g - 1))}>Earlier gate</button><button className="btn" data-act="mvr" onClick={act('mvr', () => moveGate(it.id, g + 1))}>Later gate</button>{p ? <button className="btn" data-act="unpin" onClick={() => moveGate(it.id, mn)}>Reset to auto</button> : null}<span className="muted">{p ? (p >= mn ? `Pinned to ${gateTxt(p)}. ${allowTxt(mn)}.` : `Pinned to ${gateTxt(p)}, but its links push it to ${gateTxt(mn)}.`) : `At ${gateTxt(g)}, the earliest its links allow. Drag its marker on the map to pin it.`}</span></div>;
}
function RelGateRow({ C, x }: { C: Computed; x: RelStat }) {
  const p = x.r.gate, last = x.at >= C.N;
  return <div className="btns"><button className="btn" data-act="rg-l" disabled={x.at <= x.land} onClick={act('rg-l', () => moveRelGate(x.r.id, x.at - 1))}>Earlier gate</button><button className="btn" data-act="rg-r" disabled={last} title={last ? 'Already at the last gate' : undefined} onClick={act('rg-r', () => moveRelGate(x.r.id, x.at + 1))}>Later gate</button>{p ? <button className="btn" data-act="rg-x" onClick={() => moveRelGate(x.r.id, x.land)}>Reset to auto</button> : null}<span className="muted">{p ? (p >= x.land ? `Pinned to ${gateTxt(p)}. Its last task lands in step ${x.land}.` : `Pinned to ${gateTxt(p)}, but its last task lands in step ${x.land}.`) : `At ${gateTxt(x.at)}, where its last task lands. Drag its triangle on the map to pin it later.`}</span></div>;
}
/** "Show under" for milestones and externals: their top section, or any objective or feature. It only moves the row. */
function UnderRow({ C, it }: { C: Computed; it: Item }) {
  const o = (n: Item, pad: string) => <option key={n.id} value={n.id}>{`${pad}${C.lbl[n.id]} ${n.name}`}</option>;
  const set = (v: string) => mutate((S, C) => { const x = itm(S, it.id)!, p = C.map[v]; x.parent = p && (p.type === 'obj' || p.type === 'feat') ? p.id : null; if (!x.parent) { if (x.type === 'ms') S.msCollapsed = false; else S.extCollapsed = false } for (let a = p; a; a = C.map[a.parent!]) a.collapsed = false });
  return <><label className="field">Show under<select id="f-parent" data-f="parent" value={it.parent || ''} onChange={e => set(e.target.value)}><option value="">{`${it.type === 'ms' ? 'Milestones' : 'External dependencies'} section (top)`}</option>{(C.kids.root || []).filter(n => n.type === 'obj').flatMap(ob => [o(ob, ''), ...featsOf(C, ob).map(f => o(f, '\u00a0\u00a0\u00a0'))])}</select></label><p className="hint">Only where its row is shown. It doesn't add links.</p></>;
}

// ------------------------------------------------------------------ ticket link
const urlBad = (it: Item) => { const v = String(it.url || '').trim(); return !!v && !okUrl(v) };
function TkSay({ S, it }: { S: Plan; it: Item }) {
  const u = tkUrl(S, it), k = tkKey(it);
  return urlBad(it) ? <span className="ferr">Only http:// and https:// links work.</span> : u ? <a className="tkl" href={u} target="_blank" rel="noopener noreferrer">{`Open ${k || 'ticket'} in a new tab`}</a>
    : k ? <>{'Set a ticket link address in '}<button className="lnk inl" data-cal="0" onClick={() => openCal(null)}>plan settings</button>{', or a link override here, to open this ticket from the plan.'}</> : <>{'Leave it blank to use the plan\'s ticket link address.'}</>;
}

// ------------------------------------------------------------------ item editor
/** Status changes stamp the started and done dates (handlers.js). */
function setStatus(id: string, v: string) {
  mutate(S => {
    const it = itm(S, id)!, td = todayIso(); it.status = v; if (v === 'done') it.blocker = '';
    if (it.type === 'ext') { if (v === 'delivered') { if (!it.doneOn) it.doneOn = td } else it.doneOn = '' }
    if (it.type === 'task') { if (v === 'doing') { if (!it.startedOn) it.startedOn = td; it.doneOn = '' } else if (v === 'done') { if (!it.startedOn) it.startedOn = td; if (!it.doneOn) it.doneOn = td } else if (v === 'todo') { it.startedOn = ''; it.doneOn = '' } else it.doneOn = '' }
  });
}
function Arm({ label, armed: alabel, onFire, ...rest }: { label: string; armed: string; onFire: () => void } & React.ButtonHTMLAttributes<HTMLButtonElement> & Record<`data-${string}`, string>) {
  const [on, setOn] = useState(false), t = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(t.current), []);
  return <button {...rest} data-armed={on ? '1' : undefined} onClick={() => { clearTimeout(t.current); if (on) { setOn(false); onFire(); return } setOn(true); t.current = setTimeout(() => setOn(false), 3500) }}>{on ? alabel : label}</button>;
}
const relName = (S: Plan, id: string) => S.releases.find(r => r.id === id)?.name;
function RelOpts({ S }: { S: Plan }) { return <>{S.releases.map(r => <option key={r.id} value={r.id}>{r.name || 'Untitled release'}</option>)}</> }

function ItemEditor({ S, C, v, it }: { S: Plan; C: Computed; v: ViewState; it: Item }) {
  const kind = KIND[it.type], pm = v.view === 'map' && v.prioRows && it.type === 'task', ext = it.type === 'ext', id = it.id;
  const hasTk = ['task', 'feat', 'obj', 'ext'].includes(it.type), mo: string[] = [], more: ReactNode[] = [];
  if (hasTk) { more.push(<><label className="field">Link override<input id="f-url" data-f="url" type="url" value={it.url} aria-invalid={urlBad(it) ? true : undefined} placeholder="Optional full https:// link" autoComplete="off" onFocus={beginEdit} onChange={e => { const v = e.target.value; soft(S => { itm(S, id)!.url = v }) }} /></label><p className="hint" id="f-tkl"><TkSay S={S} it={it} /></p></>); if (okUrl(it.url) || String(it.url || '').trim()) mo.push('link override') }
  if (it.type === 'task') { more.push(<><label className="field">Pinned to step<input id="f-earliest" data-f="earliest" type="number" min="1" inputMode="numeric" value={it.earliest || ''} placeholder="Auto" onFocus={beginEdit} onChange={e => { const n = +e.target.value; soft(S => { itm(S, id)!.earliest = n > 0 ? Math.floor(n) : null }) }} /></label><p className="hint">Keeps it at this step or later.</p></>); if (it.earliest) mo.push('pinned to step ' + it.earliest) }
  if (it.type === 'ms' || ext) { more.push(<UnderRow C={C} it={it} />); if (it.parent) mo.push('shown under ' + (C.lbl[it.parent] || '')) }
  const owner = <label className="field">{ext ? 'Contact' : 'Owner'}<F it={it} f="owner" id="f-owner" placeholder={ext ? 'Who to ask on their side' : 'Unassigned'} /></label>;
  const key = <label className="field">Ticket key<F it={it} f="key" id="f-key" placeholder="e.g. UDM-1031" /></label>, kk = String(it.key || '').trim();
  const status = (label: string, opts: [string, string][], val = it.status) => <label className="field">{label}<select id="f-status" data-f="status" value={val} onChange={e => setStatus(id, e.target.value)}>{opts.map(([v, l]) => opt(v, l))}</select></label>;
  const due = (label: string) => <label className="field">{label}<DateIn id="f-due" data-f="due" value={it.due} set={(S, v) => { itm(S, id)!.due = v }} /></label>;
  const date = (f: 'startBy' | 'startedOn' | 'doneOn', label: string) => <label className="field">{label}<DateIn id={'f-' + f} data-f={f} value={it[f]} set={(S, v) => { itm(S, id)![f] = v }} /></label>;
  const crit = C.crit.has(id) ? [<br />, 'On the critical path.'] : [];
  let body: ReactNode = null; const side: ReactNode[] = [];
  if (it.type === 'task') {
    const s = C.step[id], ef = C.eff[id]!, ls = C.links(it), lt = (l: Link) => C.lbl[l.id] + ' ' + (C.isX(l.id) ? 'is delivered' : l.type[0] === 'S' ? 'starts' : 'finishes');
    const sw = ls.filter(l => l.type[1] === 'S' && !C.sat(l)), fw = ls.filter(l => l.type[1] === 'F' && !C.sat(l)), bl = ls.filter(l => l.st === 'blocked');
    const frn = relName(S, C.map[it.parent!]?.rel || ''), orn = it.rel && it.rel !== '-' ? relName(S, it.rel) : '';
    const w = C.warn[id] || [], rk = C.rank[id];
    body = <>
      <div className="two">{status('Status', [['todo', 'Not started'], ['doing', 'In progress'], ['done', 'Done'], ['blocked', 'Blocked']])}{owner}</div>
      <div className={'info ' + ef}>{J(<b>{`Step ${s} of ${C.N}`}</b>, '. ' + LBL[ef], ef === 'blocked' && it.blocker.trim() ? ': ' + it.blocker : '',
        bl.length ? [<br />, `Blocked link${bl.length > 1 ? 's' : ''}: ` + bl.map(l => C.lbl[l.id] + (l.note ? ` (${l.note})` : '')).join(', ')] : null,
        sw.length && it.status !== 'done' ? [<br />, "Can't start until: " + sw.map(lt).join(', ')] : null,
        fw.length && it.status !== 'done' ? [<br />, "Can't finish until: " + fw.map(lt).join(', ')] : null,
        ef === 'done' ? null : [heldTxt(C, heldBy(C, id)), lateTxt(C, id)], crit)}</div>
      {w.length ? <div className="info warn">{`Status breaks ${w.length === 1 ? 'a link' : w.length + ' links'}: ${w.map(l => `this is ${l.type[1] === 'S' ? 'started' : 'done'} but ${C.lbl[l.id]} has not ${l.type[0] === 'S' ? 'started' : 'finished'} (${l.type})`).join('; ')}.`}</div> : null}
      <div className="two">{date('startBy', 'Start by')}{due('Due')}</div><DateSay C={C} it={it} />
      <DepBlock C={C} it={it} title="Depends on" />
    </>;
    side.push(<EdBox key="det" k="det" title="Details" say={[kk, orn, it.rel === '-' && 'no release', rk && 'priority ' + rk, it.blocker.trim() && 'blocker'].filter(Boolean).join(', ')}>{key}
      <div className="two"><label className="field">Feature<select id="f-parent" data-f="parent" value={it.parent || ''} onChange={e => { const p = e.target.value; mutate((S, C) => { placeItem(S, C, id, p, null); C.map[p]!.collapsed = false }) }}>{S.items.filter(f => f.type === 'feat' && C.lbl[f.id]).map(f => <option key={f.id} value={f.id}>{`${C.lbl[f.id]} ${f.name}`}</option>)}</select></label>
        <label className="field">Release<select id="f-rel" data-f="rel" value={it.rel} onChange={e => { const v = e.target.value; mutate(S => { itm(S, id)!.rel = v }) }}><option value="">{`Same as feature (${frn || 'none'})`}</option><option value="-">No release</option><RelOpts S={S} /></select></label></div>
      <div className="two"><label className="field">Priority<CommitInput id="f-prio" type="number" min="1" step="1" inputMode="numeric" value={rk ? String(rk) : ''} placeholder="Not prioritized" aria-describedby="f-prioh"
        onCommit={val => { const t = val.trim(), n = Math.floor(+t), r = C.rank[id] || null; if (t ? !(n > 0) || n === r : !r) return; mutate((S, C) => prioPut(S, C, id, t ? n - 1 : null)) }} /></label>
        <label className="field">External blocker<F it={it} f="blocker" id="f-blocker" placeholder="Outside this plan" /></label></div>
      <p className="hint" id="f-prioh">{`${rk ? `${rk} of ${Object.keys(C.rank).length} prioritized. ` : ''}Priority 1 comes first; blank takes it off the list.`}</p>
    </EdBox>);
    side.push(<EdBox key="step" k="step" title="Step and dates" say={['step ' + s, it.startedOn && 'started ' + fd(dn(it.startedOn)!), it.doneOn && 'done ' + fd(dn(it.doneOn)!)].filter(Boolean).join(', ')}>
      <MoveRow C={C} it={it} /><div className="two">{date('startedOn', 'Started')}{date('doneOn', 'Done')}</div><p className="hint">Filled in when the status changes.</p></EdBox>);
  } else if (it.type === 'ms') {
    const ls = C.links(it), dd = ls.filter(C.sat).length, ef = C.eff[id];
    body = <>
      <div className="two">{status('Reached', [['todo', 'When links are met'], ['done', 'Mark as reached']], it.status === 'done' ? 'done' : 'todo')}{owner}</div>
      <div className={'info' + (held(C, id) ? ' blocked' : '')}>{J(<b>{`Gate after step ${C.step[id]}`}</b>, '. ' + (ef === 'reached' ? (it.status === 'done' ? 'Marked as reached' : 'Reached: every link is satisfied') : ls.length ? `Open: ${dd} of ${ls.length} links satisfied` : 'Open: add what it requires, or mark it reached') + '.', ef === 'reached' ? null : [heldTxt(C, heldBy(C, id)), lateTxt(C, id)], crit)}</div>
      <div className="two"><label className="field">Target<F it={it} f="target" id="f-target" placeholder="e.g. sprint 3" /></label>{due('Due date')}</div><DateSay C={C} it={it} />
      <DepBlock C={C} it={it} title="Requires" />
    </>;
    side.push(<EdBox key="step" k="step" title="Gate" say={it.gate ? 'pinned' : ''}><GateRow C={C} it={it} /></EdBox>);
  } else if (ext) {
    const ef = C.eff[id]!, f = C.df[id] || {}, out = C.succ[id] || [];
    body = <>
      <div className="two">{status('Status', XS)}{due('Expected date')}</div>
      <div className={'info' + (ef === 'blocked' ? ' blocked' : '')}>{J(<b>{LBL[ef]}</b>, (it.due ? `. Expected ${fd(dn(it.due)!)}` : '') + '.', ef !== 'delivered' ? [<br />, `${out.length} ${out.length === 1 ? 'item waits' : 'items wait'} on this until it is delivered.`] : null,
        f.od ? [<br />, <b className="ltc">{`Overdue by ${days(f.od)}`}</b>, '.'] : null, f.rk && !f.their ? [<br />, <b className="ltc">At risk:</b>, ` ${rkTxt(C, f)}.`] : null,
        ef === 'delivered' ? null : [heldTxt(C, heldBy(C, id)), lateTxt(C, id)], crit)}</div>
      <div className="two"><label className="field">Team<F it={it} f="team" id="f-team" placeholder="e.g. Platform team" /></label>{owner}</div>
      <DepBlock C={C} it={it} title="Needs from us first" />
    </>;
    side.push(<EdBox key="det" k="det" title="Details" say={[it.ref, it.doneOn && 'delivered ' + fd(dn(it.doneOn)!)].filter(Boolean).join(', ')}><div className="two"><label className="field">Their ticket or link<F it={it} f="ref" id="f-ref" placeholder="e.g. PLAT-412" /></label>{date('doneOn', 'Delivered on')}</div></EdBox>);
    side.push(<EdBox key="step" k="step" title="Gate" say={it.gate ? 'pinned' : ''}><GateRow C={C} it={it} /></EdBox>);
  } else if (it.type === 'feat') {
    const ts = tasksUnder(C, it), ss = ts.map(t => C.step[t.id]!), own = new Set(ts.map(t => t.id)), up = (d: string) => C.isP(d) ? d : C.map[d]!.parent!;
    const waits = [...new Set(ts.flatMap(t => C.links(t).map(l => l.id)).filter(d => !own.has(d)).map(up))];
    const feeds = [...new Set(ts.flatMap(t => C.succ[t.id] || []).filter(d => !own.has(d)).map(up))];
    const over = ts.filter(t => t.rel).length, pc = palNow(it.color);
    body = <>
      <div className="two">{owner}<label className="field">Release<select id="f-rel" data-f="rel" value={it.rel} onChange={e => { const v = e.target.value; mutate(S => { itm(S, id)!.rel = v }) }}><option value="">No release</option><RelOpts S={S} /></select></label></div>{over ? <p className="hint">{`${over} ${over === 1 ? 'task sets' : 'tasks set'} its own release.`}</p> : null}
      <div className="info">{J(<b>{`${ts.length} ${ts.length === 1 ? 'task' : 'tasks'}`}</b>, ts.length ? `, steps ${Math.min(...ss)} to ${Math.max(...ss)}, ${ts.filter(t => t.status === 'done').length} done` : '')}</div>
      <div className="btns"><button className="btn sm" data-act="add-task" onClick={() => addItem('task', id)}><Ico n="plus" />Add task</button></div>
      <DepBlock C={C} it={it} title="Feature depends on" say="Every task in it waits on these." />
    </>;
    side.push(<EdBox key="flow" k="flow" title="Waits on and feeds" say={`waits on ${waits.length}, feeds ${feeds.length}`}>
      <h3>{'Waits on, all tasks '}<span>{waits.length}</span></h3><div className="ilist">{waits.length ? waits.map(d => <ItemChip key={d} C={C} d={d} />) : <p className="muted">No outside dependencies.</p>}</div>
      <h3>{'Feeds '}<span>{feeds.length}</span></h3><div className="ilist">{feeds.length ? feeds.map(d => <ItemChip key={d} C={C} d={d} />) : <p className="muted">Nothing outside this feature waits on it.</p>}</div></EdBox>);
    side.push(<EdBox key="det" k="det" title="Details" say={[kk, it.color && 'color'].filter(Boolean).join(', ')}>{key}<div className="field">Color<div className="sws" role="group" aria-label="Feature color">
      {PAL.map(c => <button key={c} className={'sw2' + (pc === c ? ' on' : '')} data-col={c} style={{ background: c }} aria-label={'Color ' + c} aria-pressed={pc === c} onClick={() => mutate(S => { itm(S, id)!.color = c })}></button>)}
      <label className={'sw2 cust' + (it.color && !PAL.includes(pc) ? ' on' : '')} title="Pick any color"><input type="color" id="f-color" data-f="color" value={palNow(okc(it.color)) || PAL[0]} aria-label="Custom color" onFocus={beginEdit} onChange={e => { const v = e.target.value; soft(S => { itm(S, id)!.color = v }) }} /></label>
      <button className={'sw2' + (it.color ? '' : ' on')} data-col="" title="No color" aria-label="No color" aria-pressed={!it.color} onClick={() => mutate(S => { itm(S, id)!.color = '' })}><Ico n="x" /></button></div></div></EdBox>);
  } else {
    const fs = featsOf(C, it), fdn = fs.filter(f => featDone(C, f)).length, fl = fs.filter(f => featLate(C, f)).length, frk = fs.filter(f => featRisk(C, f)).length;
    body = <>
      {owner}<div className="info">{J(<b>{`${fdn} of ${fs.length} ${fs.length === 1 ? 'feature' : 'features'} done`}</b>, fl ? [<br />, <span className="ltc">{`${fl} ${fl === 1 ? 'feature has' : 'features have'} late work`}</span>] : null, frk ? [<br />, <span className="ltc">{`${frk} ${frk === 1 ? 'feature is' : 'features are'} at risk`}</span>] : null)}</div>
      <h3>{'Features '}<span>{fs.length}</span></h3><div className="ilist">{fs.length ? fs.map(f => { const t = tasksUnder(C, f); return <ItemChip key={f.id} C={C} d={f.id} pre={<FeatDot C={C} f={f} />} meta={<span className="muted">{`${t.filter(x => x.status === 'done').length}/${t.length} tasks`}</span>} /> }) : <p className="muted">No features yet.</p>}</div>
      <div className="btns"><button className="btn sm" data-act="add-feat" onClick={() => addItem('feat', id)}><Ico n="plus" />Add feature</button></div>
    </>;
    side.push(<EdBox key="det" k="det" title="Details" say={kk}>{key}</EdBox>);
  }
  const nt = String(it.notes || '').trim();
  const up = (a: 'up' | 'down') => act(a, () => (pm ? prioMove : move)(id, a === 'up' ? -1 : 1));
  return <>
    <PanelHd title={`${kind} ${C.lbl[id] || ''}`} label="Close editor" onClose={closeEditor} />
    <label className="field">Name<F it={it} f="name" id="f-name" /></label>
    {body}
    <div className="edsecs">{side}
      <EdBox k="notes" title="Notes" say={nt && (nt.length > 40 ? nt.slice(0, 40).trimEnd() + '…' : nt)}><textarea id="f-notes" data-f="notes" aria-label="Notes" placeholder="Acceptance criteria, links, ticket numbers" value={it.notes} onFocus={beginEdit} onChange={e => { const v = e.target.value; soft(S => { itm(S, id)!.notes = v }) }} /></EdBox>
      {more.length ? <EdBox k="more" title="More options" say={mo.join(', ')}>{more.map((m, i) => <Frag key={i}>{m}</Frag>)}</EdBox> : null}
      <ItemHistory key={id} id={id} /></div>
    <div className="acts">{pm ? <><button className="btn" data-act="up" title="Move up the priority order" disabled={C.rank[id] === 1} onClick={up('up')}>Move up</button><button className="btn" data-act="down" title="Move down the priority order" disabled={!C.rank[id]} onClick={up('down')}>Move down</button></>
      : <><button className="btn" data-act="up" onClick={up('up')}>Move up</button><button className="btn" data-act="down" onClick={up('down')}>Move down</button></>}
      <Arm key={id} className="btn danger" data-act="del" title={`Delete this ${kind.toLowerCase()}`} label="Delete" armed={it.type === 'task' || it.type === 'ms' || ext ? 'Click again to delete' : (n => `Delete with ${n} ${n === 1 ? 'task' : 'tasks'}?`)(tasksUnder(C, it).length)} onFire={() => del(id)} /></div>
  </>;
}
function Frag({ children }: { children: ReactNode }) { return <>{children}</> }

// ------------------------------------------------------------------ release editor
function ReleaseEditor({ S, C, v, rx }: { S: Plan; C: Computed; v: ViewState; rx: RelStat }) {
  const r = rx.r, rid = r.id, pct = rx.ts.length ? Math.round(rx.done / rx.ts.length * 100) : 0, lp = relLeft(rx);
  const [lst, setLst] = useState<string | null>(null), lk = lst && lp.some(p => p.k === lst) ? lst : '';
  const setR = (f: 'name' | 'target' | 'notes' | 'due', val: string) => soft(S => { const x = S.releases.find(x => x.id === rid); if (x) x[f] = val });
  const rf = (f: 'name' | 'target' | 'notes', idd: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => <input id={idd} data-rf={f} value={r[f]} onFocus={beginEdit} onChange={e => setR(f, e.target.value)} {...extra} />;
  const chips = (ids: string[], all = true) => ids.map(d => <ItemChip key={d} C={C} d={d} all={all} />);
  return <>
    <PanelHd title="Release" label="Close editor" onClose={closeEditor} />
    <div className={'info' + (rx.ts.length && !lp.length ? ' ready' : '')}>{!rx.ts.length ? J(<b>No tasks yet</b>, '. Assign a feature or task to this release to see what is left.')
      : lp.length ? J(<b>Left to release:</b>, ' ', lp.map((p, i) => [i ? ' · ' : '', <button className="lnk rlp" id={'rl-' + p.k} data-rl={p.k} aria-expanded={p.k === lk} onClick={() => setLst(p.k === lk ? null : p.k)}>{p.t}</button>]))
      : r.status === 'released' ? J(<b>Released</b>, '. Every task in it is done.') : J(<b>Ready to release</b>, '. Every task in it is done and nothing it waits on is still open.')}</div>
    {lk ? <div className="ilist">{chips(rx[lk as 'todo' | 'up' | 'ms' | 'xt'])}</div> : null}
    {v.view === 'map' && rx.ts.length ? <><CheckRow cls="pk rhd" id="f-rhide" checked={v.relHide === rid} onChange={e => setView({ relHide: e.target.checked ? rid : null })} inner={<span className="nm">Hide the rest</span>} /><p className="hint">Shows only the rows with this release's work and what it waits on, until you close the release.</p></> : null}
    <label className="field">Name{rf('name', 'f-name')}</label>
    <div className="two"><label className="field">Target{rf('target', 'f-target', { placeholder: 'e.g. end of PI or a date' })}</label><label className="field">Status<select id="f-rstatus" data-rf="status" value={r.status} onChange={e => { const val = e.target.value; mutate(S => { const x = S.releases.find(x => x.id === rid); if (x) x.status = val }) }}>{Object.entries(RST).map(([k, l]) => opt(k, l))}</select></label></div>
    <label className="field">Due date<DateIn id="f-rdue" data-rf="due" value={r.due || ''} set={(S, val) => { const x = S.releases.find(x => x.id === rid); if (x) x.due = val }} /></label>{rx.land ? <RelGateRow C={C} x={rx} /> : null}<RelSay C={C} x={rx} />
    <div className="info">{J(<b>{`${rx.done} of ${rx.ts.length} tasks done (${pct}%)`}</b>, rx.land ? [<br />, `Last task lands after step ${rx.land}.`] : null, rx.blk ? [<br />, `${rx.blk} blocked or held up by a blocker.`] : null)}</div>
    <h3>{'Features '}<span>{rx.feats.length}</span></h3><div className="ilist">{rx.feats.length ? rx.feats.map(d => <ItemChip key={d} C={C} d={d} pre={<FeatDot C={C} f={C.map[d]!} />} />) : <p className="muted">Assign a feature from its editor.</p>}</div>
    <h3>{'Tasks '}<span>{rx.ts.length}</span></h3><div className="ilist">{rx.ts.length ? chips(rx.ts.map(t => t.id)) : <p className="muted">No tasks yet.</p>}</div>
    <h3>{'Needed from outside '}<span>{rx.up.length}</span></h3><div className="ilist">{rx.up.length ? chips(rx.up) : <p className="muted">This release depends only on its own work.</p>}</div>
    {rx.xt.length ? <><h3>{'Waiting on external teams '}<span>{rx.xt.length}</span></h3><div className="ilist">{chips(rx.xt, false)}</div></> : null}
    <label className="field">Notes<textarea id="f-notes" data-rf="notes" placeholder="Scope, release criteria, links" value={r.notes} onFocus={beginEdit} onChange={e => setR('notes', e.target.value)} /></label>
    <div className="acts"><Arm key={rid} className="btn danger" data-act="del-rel" label="Delete release" armed="Click again: tasks keep their place" onFire={() => { mutate(S => { S.releases = S.releases.filter((x: Release) => x.id !== rid); S.items.forEach(i => { if (i.rel === rid) i.rel = '' }) }); setView({ selRel: null }) }} /></div>
  </>;
}

// ------------------------------------------------------------------ Plan settings
/** Live sync's place in Plan settings. The sync itself (sync.js syncSet and friends) is the data port's LiveSync; this
 * shell shows the classic lines for a server with integrations off or none turned on until it lands. */
function SyncSection({ openSettings }: { openSettings: () => void }) {
  const up = useStore(s => s.server.up), [intg, setIntg] = useState<{ enabled: boolean; items: { enabled: boolean }[] } | null | undefined>(undefined);
  useEffect(() => { if (up) api<{ enabled: boolean; items: { enabled: boolean }[] }>('GET', '/api/integrations').then(setIntg, () => setIntg(null)) }, [up]);
  const set = <button className="lnk inl" data-appset="" onClick={openSettings}>Settings</button>;
  return <><h3>Live sync</h3>{!intg ? <p className="hint">Loading…</p> : !intg.enabled ? <p className="hint">{'Integrations are off on this server. '}{set}{' > '}<i>Integrations</i>{' says how to turn them on.'}</p>
    : <><label className="field">Follow issues from<select id="c-sync" data-sf="int" value="" disabled><option value="">Nothing: not linked</option></select></label>{intg.items.some(p => p.enabled) ? null : <p className="hint">{'No integration is turned on yet. Set one up in '}{set}{' > '}<i>Integrations</i>.</p>}</>}</>;
}
function PlanSettings({ S, openSettings }: { S: Plan; openSettings: () => void }) {
  const k = S.itemIds === 'key', tu = S.ticketUrl || '', a = okUrl(tu), ex = S.items.map(tkKey).find(x => x && !okUrl(x)) || 'UDM-123';
  const tw = S.taskW, kl = S.taskLabel === 'key', n = Object.keys(S.stepW || {}).length;
  const set = (fn: (S: Plan) => void) => mutate(fn);
  return <>
    <PanelHd title="Plan settings" label="Close plan settings" onClose={closeEditor} />
    <p className="dsay scope"><Ico n="info" /><span>{'For everyone on this plan. Your own name, theme and map preferences are in '}<button className="lnk inl" data-appset="" onClick={openSettings}>Settings</button>{' at the foot of the sidebar.'}</span></p>
    <p className="dsay">Late starts, overdue work and risks are worked out as of the status date.</p>
    <label className="field">Status date{S.cal.asof ? null : <span className="muted">{` · blank, so today (${fd(dn(todayIso())!)})`}</span>}<CommitInput id="c-asof" data-cf="asof" type="date" value={S.cal.asof} onCommit={v => set(S => { S.cal.asof = okd(v) })} /></label>
    <p className="hint">{S.cal.asof ? <button className="lnk" data-act="asof-today" onClick={() => { set(S => { S.cal.asof = '' }); document.getElementById('c-asof')?.focus() }}>Use today instead</button> : 'Leave it blank to follow today\'s date.'}</p>
    <label className="field">Item IDs<select id="c-ids" data-pf="itemIds" value={k ? 'key' : 'outline'} onChange={e => { const v = e.target.value; set(S => { S.itemIds = v === 'key' ? 'key' : 'outline' }) }}><option value="outline">Outline numbers (1.2.3)</option><option value="key">Ticket keys (UDM-123)</option></select></label>
    <p className="hint">With ticket keys, features and tasks show their ticket key in place of the outline number. Ones without a key keep their number. Objectives, milestones and external items always keep theirs.</p>
    <label className="field">Ticket link address<CommitInput id="c-tku" data-pf="ticketUrl" type="url" value={tu} aria-invalid={tu && !a ? true : undefined} placeholder="e.g. https://jira.example/browse/" autoComplete="off" onCommit={v => set(S => { S.ticketUrl = v.trim() })} /></label>
    <p className="hint">{J(a ? `Ticket keys open in a new tab. ${ex} opens ${a + encodeURIComponent(ex)}` : tu ? [<span className="ferr">Only http:// and https:// addresses work.</span>, ' Ticket keys stay plain text until this is fixed'] : 'With an address, each ticket key becomes a link to the address plus the key. Leave it blank to keep keys as plain text', '. An item\'s link override always wins.')}</p>
    <h3>Map layout</h3>
    <label className="field" style={{ marginTop: 0 }}>Task box width<select id="c-tw" data-pf="taskW" value={tw ? 'fixed' : 'fill'} onChange={e => { const v = e.target.value; set(S => { S.taskW = v === 'fixed' ? S.taskW || 140 : null }) }}><option value="fill">Fill the step</option><option value="fixed">Fixed</option></select></label>
    {tw ? <label className="field">Width in pixels<CommitInput id="c-twpx" data-pf="taskWpx" type="number" min={String(TWMIN)} max={String(TWMAX)} step="10" inputMode="numeric" value={String(tw)} onCommit={v => { const x = Math.round(+v); if (v !== '' && Number.isFinite(x)) set(S => { S.taskW = Math.min(TWMAX, Math.max(TWMIN, x)) }) }} /></label> : null}
    <p className="hint">{tw ? `Every task bar on the map is ${tw}px wide (${TWMIN} to ${TWMAX}), at the start of its step. Widen a step to make room for lines after its bars.` : 'Task bars on the map stretch to the width of their step.'}</p>
    <label className="field">Task box shows<select id="c-tl" data-pf="taskLabel" value={kl ? 'key' : 'full'} onChange={e => { const v = e.target.value; set(S => { S.taskLabel = v === 'key' ? 'key' : 'full' }) }}><option value="full">ID and name</option><option value="key">Ticket key only</option></select></label>
    <p className="hint">{kl ? 'Task bars on the map show just their ticket key, or their ID when they have no key. The name is in the bar\'s tooltip and everywhere else.' : 'Task bars on the map show their ID and name.'}</p>
    <div className="field">Step widths</div><p className="hint">{`${n ? `${n} ${n === 1 ? 'step has its' : 'steps have their'} own width. ` : 'Every step uses the default width. '}Drag a step's right edge on the map to resize just that step, or Shift+drag to resize all of them.`}</p>
    <div className="btns"><button className="btn" data-act="st-reset" disabled={!n} onClick={() => set(S => { S.stepW = {} })}>Reset step widths</button></div>
    <SyncSection openSettings={openSettings} />
  </>;
}

// ------------------------------------------------------------------ the drawer
export function Editor({ openSettings }: { openSettings: () => void }) {
  const { S, C } = usePlan(), v = useView();
  const it = v.sel ? C.map[v.sel] : undefined, rx = v.selRel ? C.rel.find(x => x.r.id === v.selRel) : undefined, open = !!(it || rx || v.calOpen);
  useOutsideClose();
  // Focus return: when the editor closes with focus inside it, focus goes back to where it was opened from.
  const was = useRef<[string | null, string | null, boolean]>([null, null, false]), ref = useRef<HTMLElement>(null);
  // Read before the commit removes the drawer's fields: whether focus is in the editor that is closing.
  const inside = !open && (backNext || !!ref.current?.contains(document.activeElement));
  useLayoutEffect(() => {
    const [id, rid, cal] = was.current;
    if (!open) backNext = false;
    if (!open && (id || rid || cal) && inside) edBack(v, id, rid, cal);
    was.current = [it ? it.id : null, rx ? rx.r.id : null, v.calOpen && !it && !rx];
  });
  let body: ReactNode = null;
  if (v.calOpen && !it && !rx) body = <PlanSettings S={S} openSettings={openSettings} />;
  else if (rx) body = <ReleaseEditor key={rx.r.id} S={S} C={C} v={v} rx={rx} />;
  else if (it) body = <ItemEditor key={it.id} S={S} C={C} v={v} it={it} />;
  return <aside id="dr" ref={ref} className={'panel' + (open ? ' open' : '')} aria-label="Edit item">{body}</aside>;
}
