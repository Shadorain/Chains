// Quick edit (decision 53): a plain click on a task, milestone or external opens a small popover next to it with the
// fields people change most; its header button swaps it for the drawer. Cmd/Ctrl+click, the Full panel preference
// (Settings > Map), features, objectives and a phone-width window open the drawer directly, as a click did before.
// The item stays v.sel, so the dependency chain highlight and Esc work as with the drawer; v.qe marks it as quick.
import * as PO from '@radix-ui/react-popover';
import { useMemo } from 'react';
import { KIND, XS } from '../model/core';
import type { Computed, Item, Plan } from '../model/types';
import { usePlan, useStore } from '../state/hooks';
import { K, LS } from '../state/prefs';
import { mutate, setView, store } from '../state/store';
import { IconButton } from '../ui/controls';
import { inFlow } from '../ui/menus';
import { DateIn, opt } from './edparts';
import { edBack } from './Editor';
import { F, itm, relName, RelOpts, setStatus } from './ItemEditor';

/** Narrower than this, a click opens the drawer: it already fills the screen there. */
const NARROW = 600;
const QUICK: Record<string, true> = { task: true, ms: true, ext: true };
/** The element the open quick edit was opened from; re-found by id when a render replaced it. */
let anchor: HTMLElement | null = null;

export const clickOpensQuick = () => LS.get(K.clickOpens) !== 'panel';
/**
 * Opens an item from a click or key: quick edit, or the drawer when `full` (Cmd/Ctrl+click, Shift+Enter) or quick edit
 * doesn't apply. A click on the open item closes it (toggle), except Cmd/Ctrl+click on one in quick edit, which moves
 * it to the drawer. Opening the drawer from a key focuses its Name.
 */
export function openItem(id: string, o: { full?: boolean; el?: Element | null; toggle?: boolean; key?: boolean } = {}) {
  const v = store.get().v, n = store.get().plan.C.map[id];
  if (o.toggle && v.sel === id && !(o.full && v.qe === id)) { setView({ sel: null, selRel: null }); return }
  const q = !o.full && !!n && !!QUICK[n.type] && clickOpensQuick() && innerWidth > NARROW;
  anchor = o.el instanceof HTMLElement ? o.el : null;
  setView({ sel: id, selRel: null, calOpen: false, qe: q ? id : null, ...(v.msel.length ? { msel: [] } : {}) });
  if (!q && o.key) requestAnimationFrame(() => document.getElementById('f-name')?.focus());
}
/** The item's element in the view on screen: where it was clicked, else its bar, row or Grid name cell. */
function anchorOf(id: string): Element | null {
  if (anchor?.isConnected && (anchor.dataset.id === id || anchor.dataset.open === id)) return anchor;
  return [...document.querySelectorAll(`[data-id="${id}"],[data-open="${id}"]`)].find(e => !e.closest('[hidden],#dr,.menu')) ?? null;
}
const close = () => setView({ sel: null, selRel: null });
const toPanel = (id: string) => { setView({ sel: id, qe: null }); requestAnimationFrame(() => document.getElementById('f-name')?.focus()) };

export function QuickEdit() {
  const id = useStore(s => s.v.qe !== null && s.v.qe === s.v.sel ? s.v.qe : null), { S, C } = usePlan(), it = id ? C.map[id] : undefined;
  const vref = useMemo(() => ({ current: { getBoundingClientRect: () => (id && anchorOf(id)?.getBoundingClientRect()) || new DOMRect() } }), [id]);
  return <PO.Root open={!!it} onOpenChange={o => { if (!o) close() }}>
    <PO.Anchor virtualRef={vref} />
    <PO.Portal>
      {it ? <PO.Content key={it.id} id="qe" className="menu qe" aria-labelledby="qe-h" side="bottom" align="start" sideOffset={6} collisionPadding={8} sticky="always"
        style={inFlow('popover')}
        onOpenAutoFocus={e => { e.preventDefault(); document.getElementById('q-name')?.focus() }}
        // A press outside is the page's: the views switch or close it on their click, the outside click closes it after a
        // press that didn't drag (Editor.tsx useOutsideClose), so a drag on a bar leaves it open.
        onInteractOutside={e => e.preventDefault()}
        onCloseAutoFocus={e => { e.preventDefault(); const v = store.get().v; if (!v.sel && (!document.activeElement || document.activeElement === document.body)) edBack(v, it.id, null, false) }}>
        <div className="panel-hd"><h2 id="qe-h">{`${KIND[it.type]} ${C.lbl[it.id] || ''}`}</h2>
          <IconButton icon="panel" id="qe-full" label="Open in panel" title="Open in the side panel (Cmd/Ctrl+click, Shift+Enter)" onClick={() => toPanel(it.id)} />
          <IconButton icon="x" id="qe-x" label="Close quick edit" title="Close" onClick={close} /></div>
        <QuickFields S={S} C={C} it={it} />
      </PO.Content> : null}
    </PO.Portal>
  </PO.Root>;
}

/** The fields: the drawer's own (same Undo, autosave and change log), the ones changed most for each kind. */
function QuickFields({ S, C, it }: { S: Plan; C: Computed; it: Item }) {
  const id = it.id, ext = it.type === 'ext';
  const status = (label: string, opts: [string, string][], val = it.status) => <label className="field">{label}<select id="q-status" data-f="status" value={val} onChange={e => setStatus(id, e.target.value)}>{opts.map(([v, l]) => opt(v, l))}</select></label>;
  const date = (f: 'startBy' | 'due', label: string) => <label className="field">{label}<DateIn id={'q-' + f} data-f={f} value={it[f]} set={(S, v) => { itm(S, id)![f] = v }} /></label>;
  const owner = <label className="field">{ext ? 'Contact' : 'Owner'}<F it={it} f="owner" id="q-owner" placeholder={ext ? 'Who to ask on their side' : 'Unassigned'} /></label>;
  const frn = relName(S, C.map[it.parent!]?.rel || '');
  return <>
    <label className="field">Name<F it={it} f="name" id="q-name" /></label>
    {it.type === 'task' ? <>
      <div className="two">{status('Status', [['todo', 'Not started'], ['doing', 'In progress'], ['done', 'Done'], ['blocked', 'Blocked']])}{owner}</div>
      <div className="two">{date('startBy', 'Start by')}{date('due', 'Due')}</div>
      <label className="field">Release<select id="q-rel" data-f="rel" value={it.rel} onChange={e => { const v = e.target.value; mutate(S => { itm(S, id)!.rel = v }) }}><option value="">{`Same as feature (${frn || 'none'})`}</option><option value="-">No release</option><RelOpts S={S} /></select></label>
      <p className="hint">{`Step ${C.step[id]} of ${C.N}`}</p>
    </> : it.type === 'ms' ? <>
      <div className="two">{status('Reached', [['todo', 'When links are met'], ['done', 'Mark as reached']], it.status === 'done' ? 'done' : 'todo')}{owner}</div>
      {date('due', 'Due date')}
      <p className="hint">{`Gate after step ${C.step[id]}`}</p>
    </> : <>
      <div className="two">{status('Status', XS)}{date('due', 'Expected date')}</div>
      {owner}
    </>}
  </>;
}
