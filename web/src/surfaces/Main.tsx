// The main column: app bar, plan summary, sample note, toolbar (view tabs, Rows, Filter, View, Add, Undo, zoom,
// Legend, full screen), filter summary and the four view panels. Ported from index.html's <main>, map.js renderStats,
// views.js renderView, wiring.js renderFlt and the toolbar handlers in handlers.js.
import * as PO from '@radix-ui/react-popover';
import { useRef, type KeyboardEvent } from 'react';
import { Gantt } from './Gantt';
import { Grid } from './Grid';
import { Releases } from './Releases';
import { tl } from './Timeline';
import { fd } from '../model/core';
import { FST, fltOn, held, lateHeld } from '../model/compute';
import { csv, exportText, jiraCsv } from '../model/export';
import type { Computed, Plan, View } from '../model/types';
import { addHome, addItem, addRel, collapseFeatures, expandAll, toggleFocus, unnudge, zoomBy, zoomTo } from '../state/actions';
import { download, fileSafe } from '../state/api';
import { usePlan, useStore, useView } from '../state/hooks';
import { archivePlan, beginEdit, store, canUndo, dismissNote, duplicatePlan, setFlt, setLines, setPrioRows, setTags, setView, soft, undo, ZMAX, ZMIN, type ViewState } from '../state/store';
import { Ico } from '../ui/Icon';
import { Check, inFlow, Item, Menu, Pop, Sep } from '../ui/menus';
import { MapView } from './Map';
import legendHtml from './legend.html' with { type: 'text' };

// ------------------------------------------------------------------ app bar
function AppBar() {
  const { S, C } = usePlan(), save = useStore(s => s.save), histOpen = useStore(s => s.v.histOpen), cur = useStore(s => s.cur);
  const asTx = `As of ${fd(C.T)}${S.cal.asof ? ' (set)' : ''}`, asTip = (S.cal.asof ? 'Status date, set in Plan settings' : 'Status date: today') + '. Late, overdue and at-risk are worked out as of this date. Click to change it';
  const dl = (ext: string, text: string, type?: string) => download('relyk-chains-' + fileSafe(S.title) + ext, text, type);
  return <header className="appbar">
    <button className="btn icon" id="rail-tg" aria-label="Show plans" title="Show plans" onClick={() => setView({ railOpen: !store.get().v.railOpen })}><Ico n="menu" /></button>
    <input id="ttl" className="ttl" aria-label="Plan name" value={S.title} onFocus={beginEdit} onChange={e => { const v = e.target.value; soft(S => { S.title = v }) }}
      onBlur={e => { if (!e.target.value.trim()) soft(S => { S.title = 'Untitled plan' }) }} />
    <span id="save" className={'save' + (save.cls ? ' ' + save.cls : '')} role="status" title={save.tip}>{save.text}</span>
    <button className="btn quiet asof" id="asof-btn" data-cal="0" title={asTip} onClick={openPlanSettings}><Ico n="calendar" />{asTx}</button>
    <span className="grow"></span>
    <button className="btn quiet" id="hist-btn" aria-label="History" aria-pressed={histOpen} title="Change log and saved versions" disabled={!cur} onClick={() => setView({ histOpen: !histOpen, ...(histOpen ? {} : { sel: null, selRel: null, calOpen: false }) })}><Ico n="history" /><span className="bl">History</span></button>
    <Menu id="more" label="More" trigger={<button className="btn quiet icon" id="more-btn" aria-label="More" title="More: plan settings, copy, download, archive"><Ico n="more" /></button>}>
      <Item data-m="plan" onSelect={() => { openPlanSettings(); requestAnimationFrame(() => setTimeout(() => document.getElementById('c-ids')?.focus())) }}><Ico n="settings" />Plan settings</Item>
      <Item data-m="dup" onSelect={duplicatePlan}><Ico n="copy" />Duplicate plan</Item>
      <p className="fh" aria-hidden="true">Download</p>
      <Item data-m="json" aria-label="Download plan file (JSON)" onSelect={() => dl('.json', exportText(S))}><Ico n="download" />Plan file (JSON)</Item>
      <Item data-m="csv" aria-label="Download CSV" onSelect={() => dl('.csv', csv(S, C), 'text/csv')}><Ico n="download" />CSV</Item>
      <Item data-m="jira" aria-label="Download for Jira (CSV)" onSelect={() => dl('-jira.csv', jiraCsv(S, C), 'text/csv')}><Ico n="download" />For Jira (CSV)</Item>
      <Sep />
      <Item data-m="arch" onSelect={archivePlan}><Ico n="archive" />Archive plan</Item>
    </Menu>
  </header>;
}
/** Plan settings open in the editor drawer (the drawer surface renders them). */
const openPlanSettings = () => setView({ calOpen: true, sel: null, selRel: null, histOpen: false });

// ------------------------------------------------------------------ summary (map.js renderStats)
function Summary({ S, C, v }: { S: Plan; C: Computed; v: ViewState }) {
  const c: Record<string, number> = {}; C.order.forEach(t => { c[C.eff[t.id]!] = (c[C.eff[t.id]!] || 0) + 1 });
  const nodes = [...C.mss, ...C.exts, ...C.order];
  const down = C.order.filter(t => held(C, t.id) && C.eff[t.id] !== 'blocked').length, mr = C.mss.filter(m => C.done(m.id)).length;
  const all = [...nodes, ...C.feats].flatMap(n => C.own(n)), bl = all.filter(l => l.st === 'blocked').length, nw = Object.keys(C.warn).length;
  const dfl = nodes.map(n => C.df[n.id] || {}), nl = dfl.filter(f => f.ls || f.od).length, no = dfl.filter(f => f.od).length, nr = dfl.filter(f => f.rk).length;
  const lh = nodes.filter(n => lateHeld(C, n.id) && !C.df[n.id]?.od && !C.df[n.id]?.ls).length;
  const xd = C.exts.filter(x => C.done(x.id)).length, xo = C.exts.filter(x => !C.done(x.id)), xbad = xo.some(x => C.df[x.id]?.od || C.df[x.id]?.rk);
  const n = C.order.length, nd = c.done || 0, pct = n ? Math.min(nd < n ? 99 : 100, Math.round(nd / n * 100)) : 0;
  const pr = (k: string) => ({ 'data-focus': k, 'aria-pressed': v.focus === k, onClick: () => toggleFocus(k) });
  const s = (x: number, one: string, many: string) => x === 1 ? one : many;
  const segs = ([['done', 'done'], ['doing', 'in progress'], ['ready', 'ready now'], ['waiting', 'waiting'], ['blocked', 'blocked']] as const).filter(([k]) => c[k]);
  const chip = (k: string, cls: string, body: React.ReactNode, tip: string) => <button key={k} className={'chip alert ' + cls} {...pr(k)} title={tip + '. Click to highlight them'}><span>{body}</span></button>;
  const chips = [
    c.blocked || down ? chip('blocked', 'a-red', <><b>{c.blocked || 0}</b>{` blocked${down ? ` · ${down} held up` : ''}`}</>, 'Blocked tasks and the tasks held up behind them') : null,
    nl || lh ? chip('late', 'a-late', <><b>{nl}</b>{` late${no ? ` · ${no} overdue` : ''}${lh ? ` · ${lh} held up` : ''}`}</>, 'Late or overdue items and the ones held up by overdue work') : null,
    nr ? chip('risk', 'a-risk', <><b>{nr}</b>{' at risk'}</>, 'Items at risk of missing their date') : null,
    nw ? chip('warn', 'a-red', <><b>{nw}</b>{' ' + s(nw, 'link conflict', 'link conflicts')}</>, 'Tasks whose status breaks a link: started or finished before what they wait on') : null,
    bl ? chip('bklink', 'a-red', <><b>{bl}</b>{' blocked ' + s(bl, 'link', 'links')}</>, `${bl} of ${all.length} links are marked blocked`) : null,
    xbad ? chip('ext', 'a-late', <><b>{xo.length}</b>{` ${s(xo.length, 'external', 'externals')} not delivered`}</>, 'External items not yet delivered, some overdue or at risk, and the work that waits on them') : null,
  ].filter(Boolean);
  const ms = C.mss.length ? `${mr} of ${C.mss.length} milestones` : '', xb = C.exts.length ? <button className="pmx" {...pr('ext')} title="Highlight the external items not yet delivered and the work that waits on them">{`${xd} of ${C.exts.length} externals delivered`}</button> : null;
  // The status date sits in the header next to Last saved; phones hide that, so the summary carries its own copy.
  const asTx = `As of ${fd(C.T)}${S.cal.asof ? ' (set)' : ''}`, asTip = (S.cal.asof ? 'Status date, set in Plan settings' : 'Status date: today') + '. Late, overdue and at-risk are worked out as of this date. Click to change it';
  return <div id="tal" className={'smry' + (v.smryOpen ? ' open' : '')} role="region" aria-label="Plan summary">
    <div className="tpg">
      {n ? <div className="pb" role="group" aria-label="Tasks by status. Click a part to highlight those tasks">{segs.map(([k, l]) => <button key={k} className={'pbs ' + k} style={{ flexGrow: c[k] }} {...pr(k)} title={`${c[k]} ${l}`} aria-label={`${c[k]} ${l}`}></button>)}</div> : null}
      <span className="ptx">{n ? <><b>{`${nd} of ${n}`}</b>{` ${s(n, 'task', 'tasks')} done · ${pct}%`}</> : 'No tasks yet'}</span>
      {ms || xb ? <span className="pmeta"><span>{ms && xb ? ms + ' · ' : ms}{xb}</span></span> : null}
      <button className="pmx asof" data-cal="0" title={asTip} onClick={openPlanSettings}>{asTx}</button>
    </div>
    {chips.length ? <button className="chip amore" aria-expanded={v.smryOpen} aria-controls="att" onClick={() => setView({ smryOpen: !v.smryOpen })}>{`${chips.length} need attention `}<Ico n="chev-down" /></button> : null}
    <div className={'att' + (chips.length ? ' has' : '')} id="att" role="group" aria-label="Needs attention">{chips.length ? chips : <span className="aok"><Ico n="check" />Nothing blocked or late</span>}</div>
  </div>;
}

// ------------------------------------------------------------------ toolbar
const TABS: [View, string, string][] = [['map', 'map', 'Dependency map'], ['grid', 'grid', 'Grid'], ['gantt', 'gantt', 'Gantt'], ['rel', 'flag', 'Releases']];
const PANEL: Record<View, string> = { map: 'board', grid: 'gridv', gantt: 'ganttv', rel: 'relv' };
function Tabs({ view }: { view: View }) {
  const ref = useRef<HTMLDivElement>(null);
  // A click on the Grid tab hands focus to the grid, as the classic page ends up; arrow keys keep it on the tabs.
  const go = (v: View, kb?: boolean) => { tl.reset = true; setView({ view: v, relPage: v === 'rel' ? null : store.get().v.relPage }); if (v === 'grid' && !kb) setTimeout(() => document.getElementById('gridv')?.focus({ preventScroll: true })) };
  // APG tabs, automatic activation: Left and Right, Home and End move to a tab and show its view.
  const key = (e: KeyboardEvent) => {
    const ts = [...ref.current!.querySelectorAll<HTMLButtonElement>('[role=tab]')], i = ts.indexOf(e.target as HTMLButtonElement), k = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: ts.length - 1 } as Record<string, number>)[e.key];
    if (i < 0 || k === undefined) return; e.preventDefault(); const t = ts[(k + ts.length) % ts.length]!; go(t.dataset.view as View, true); t.focus();
  };
  return <div className="seg tabs" role="tablist" aria-label="View" ref={ref} onKeyDown={key}>
    {TABS.map(([v, icon, l]) => <button key={v} role="tab" id={'tab-' + v} aria-controls={PANEL[v]} data-view={v} title={l} aria-selected={view === v} tabIndex={view === v ? 0 : -1} onClick={() => go(v)}><Ico n={icon} /><span className="tbl">{l}</span></button>)}
  </div>;
}

function Filter({ C, v }: { C: Computed; v: ViewState }) {
  const on = fltOn(v.flt), c: Record<string, number> = {}; C.order.forEach(t => { c[C.eff[t.id]!] = (c[C.eff[t.id]!] || 0) + 1 });
  const hideSet = (k: string, show: boolean) => { const h = new Set(v.flt.hide); if (show) h.delete(k); else h.add(k); setFlt({ ...v.flt, hide: FST.map(f => f[0]).filter(x => h.has(x)) }) };
  const pick = (p: string) => setFlt({ ...v.flt, hide: p === 'done' ? ['done'] : p === 'stuck' ? ['ready', 'doing', 'done'] : [] });
  const rv = v.view === 'rel';
  return <Pop id="flt" className="menu fl" label="Filter by status"
    trigger={<button className="btn quiet" id="flt-btn" aria-haspopup="true" aria-pressed={on} hidden={rv} disabled={rv}><Ico n="filter" /><span className="tbl">{on ? `Filter (${v.flt.hide.length})` : 'Filter'}</span><Ico n="chev-down" c="cv" /></button>}>
    <p className="fh">Show tasks that are</p>
    {FST.map(([k, l]) => <label key={k} className="fo"><input type="checkbox" data-fs={k} checked={!v.flt.hide.includes(k)} onChange={e => hideSet(k, e.target.checked)} /><span className={'dot ' + k}></span><span className="fl1">{l}</span><span className="fc">{c[k] || 0}</span></label>)}
    <div className="fq" role="group" aria-label="Quick picks"><button className="btn sm" data-fp="done" onClick={() => pick('done')}>Hide done</button><button className="btn sm" data-fp="stuck" onClick={() => pick('stuck')}>Blocked and waiting</button><button className="btn sm" data-fp="all" disabled={!on} onClick={() => pick('all')}>Show all</button></div>
    <p className="fn">Done also hides reached milestones and delivered externals. The open item always shows.</p>
    <p className="fh">On the map</p>
    <label className="fo"><input type="checkbox" data-fc="" checked={v.flt.compact} onChange={e => setFlt({ ...v.flt, compact: e.target.checked })} /><span className="fl1">Close up empty steps</span></label>
  </Pop>;
}

function Legend({ view }: { view: View }) {
  return <PO.Root>
    <PO.Trigger asChild aria-controls="lgd"><button className="btn quiet icon" id="lgd-btn" aria-haspopup="dialog" aria-label="Legend" title="Legend: what each colour, shape and tag means"><Ico n="info" /></button></PO.Trigger>
    <PO.Portal>
      {/* Swatches use the classes the views draw with, so they can't drift. data-v lists the views an entry applies to. */}
      <PO.Content id="lgd" className="lgd" aria-labelledby="lgd-h" tabIndex={-1} data-view={view === 'map' || view === 'gantt' ? view : 'list'} side="bottom" align="start" sideOffset={6} collisionPadding={8} sticky="always" style={inFlow('popover')}
        onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }}>
        <div className="lgd-hd"><h2 id="lgd-h">Legend</h2><span id="lgd-on">{{ map: 'Dependency map', grid: 'Grid', gantt: 'Gantt', rel: 'Releases' }[view]}</span><PO.Close asChild><button className="btn icon" id="lgd-x" aria-label="Close legend" title="Close"><Ico n="x" /></button></PO.Close></div>
        {/* Static markup from the classic index.html, no plan data, so React needn't build it node by node. */}
        {/* eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml -- legend.html is static, no plan data (hard rule 6) */}
        <div className="lgd-bd" dangerouslySetInnerHTML={{ __html: legendHtml }} />
      </PO.Content>
    </PO.Portal>
  </PO.Root>;
}

function Toolbar({ C, v }: { C: Computed; v: ViewState }) {
  const rv = v.view === 'rel', map = v.view === 'map', pr = map && v.prioRows, prT = pr ? 'Priority rows have no objectives or features to expand or collapse' : undefined;
  const home = (t: 'feat' | 'task') => addHome(C, v.sel, t);
  const addSub = (t: 'feat' | 'task', need: string) => { const h = home(t); return h ? `In ${C.lbl[h.id]} ${h.name || 'Untitled'}` : `Add ${need} first` };
  return <div className="toolbar" role="toolbar" aria-label="Plan tools">
    <Tabs view={v.view} />
    <span className="tsep" id="rows-sep" hidden={!map}></span>
    <div className="seg" id="rows-sw" role="group" aria-label="Rows" hidden={!map}>
      <button data-rows="tree" aria-pressed={!v.prioRows} title="Rows: Breakdown. Tasks grouped under their objectives and features" onClick={() => v.prioRows && setPrioRows(false)}><Ico n="tree" /><span className="tbl">Breakdown</span></button>
      <button data-rows="prio" aria-pressed={v.prioRows} title="Rows: Priority. One row per task, in priority order. Steps and links stay the same" onClick={() => !v.prioRows && setPrioRows(true)}><Ico n="rank" /><span className="tbl">Priority</span></button>
    </div>
    <span className="tsep" id="flt-sep" hidden={rv}></span>
    <Filter C={C} v={v} />
    <Menu id="vwl" label="View options" trigger={<button className="btn quiet" id="vw-btn" hidden={rv} disabled={rv}><Ico n="view" /><span className="tbl">View</span><Ico n="chev-down" c="cv" /></button>}>
      <p className="fh" aria-hidden="true">Rows</p>
      <Item id="exp" disabled={rv || pr} title={prT} onSelect={expandAll}>Expand all</Item>
      <Item id="col" disabled={rv || pr} title={prT} onSelect={collapseFeatures}>Collapse features</Item>
      <p className="fh" aria-hidden="true">Lines</p>
      <Check id="crit" checked={v.critOn} disabled={rv} onSelect={() => setView({ critOn: !v.critOn })}>Critical path</Check>
      <Check id="lines" checked={v.linesOn} disabled={!map} title="Dependency lines (L)" onSelect={() => setLines(!v.linesOn)}>Dependency lines<kbd className="vkb">L</kbd></Check>
      <Check id="tags" checked={v.tagsOn} disabled={rv || !v.linesOn} title={v.linesOn ? '' : 'Turn on Dependency lines to see link tags'} onSelect={() => setTags(!v.tagsOn)}>Link tags<kbd className="vkb">T</kbd></Check>
      <Item id="unnudge" disabled={rv} onSelect={unnudge}>Reset line positions</Item>
      <Sep />
      <Item id="vw-find" onSelect={() => setView({ findOpen: true })}>Find an item<kbd className="vkb">Ctrl K</kbd></Item>
    </Menu>
    <span className="tsep"></span>
    <Menu id="add" label="Add to plan" trigger={<button className="btn quiet" id="add-btn"><Ico n="plus" /><span className="tbl">Add</span><Ico n="chev-down" c="cv" /></button>}>
      <p className="fh" aria-hidden="true">Work</p>
      <Item data-add="obj" onSelect={() => addItem('obj')}>Objective</Item>
      <Item data-add="feat" disabled={!home('feat')} onSelect={() => addItem('feat', home('feat')!.id)}>Feature<span className="msub">{addSub('feat', 'an objective')}</span></Item>
      <Item data-add="task" disabled={!home('task')} onSelect={() => addItem('task', home('task')!.id)}>Task<span className="msub">{addSub('task', 'a feature')}</span></Item>
      <p className="fh" aria-hidden="true">Checkpoints</p>
      <Item data-add="ms" onSelect={() => addItem('ms')}>Milestone</Item>
      <Item data-add="ext" onSelect={() => addItem('ext')}>External dependency</Item>
      <Item data-add="rel" onSelect={addRel}>Release</Item>
    </Menu>
    <button className="btn quiet icon" id="undo" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!canUndo()} onClick={undo}><Ico n="undo" /></button>
    <div className="zm">
      <div className="seg" role="group" aria-label="Map zoom" hidden={!map}>
        <button id="zm-out" aria-label="Zoom out" title="Zoom out. Or hold Ctrl or Cmd and scroll over the map, or pinch." disabled={v.mapZ <= ZMIN + 1e-3} onClick={() => zoomBy(-1)}><Ico n="zoom-out" /></button>
        <button id="zm-0" title="Map zoom. Click to reset to 100%" onClick={() => zoomTo(1)}>{Math.round(v.mapZ * 100) + '%'}</button>
        <button id="zm-in" aria-label="Zoom in" title="Zoom in. Or hold Ctrl or Cmd and scroll over the map, or pinch." disabled={v.mapZ >= ZMAX - 1e-3} onClick={() => zoomBy(1)}><Ico n="zoom-in" /></button>
      </div>
      <span className="tsep" hidden={!map}></span>
      <Legend view={v.view} />
      <FullScreen on={v.full} />
    </div>
  </div>;
}

function FullScreen({ on }: { on: boolean }) {
  const l = on ? 'Exit full screen' : 'Full screen';
  const toggle = () => {
    const de = document.documentElement;
    try { if (!on && !document.fullscreenElement && de.requestFullscreen) Promise.resolve(de.requestFullscreen()).catch(() => {}); else if (on && document.fullscreenElement) Promise.resolve(document.exitFullscreen()).catch(() => {}) } catch { /* not allowed here: the in-page full screen still applies */ }
    setView({ full: !on });
  };
  return <button className="btn quiet icon" id="fs-btn" aria-pressed={on} aria-label={l} title={l + (on ? '. Esc also exits.' : ': hide the sidebar and header. Esc exits.')} onClick={toggle}><Ico n="maximize" c="fs-on" /><Ico n="minimize" c="fs-off" /></button>;
}

// ------------------------------------------------------------------ main
export function Main() {
  const { S, C } = usePlan(), v = useView(), noteX = useStore(s => s.noteX);
  const on = fltOn(v.flt), rv = v.view === 'rel', shown = on ? C.order.filter(t => C.fs!.has(t.id)).length : C.order.length;
  return <main className="main">
    <AppBar />
    <div className="content">
      <Summary S={S} C={C} v={v} />
      <div className="note" id="note" hidden={!S.sample || noteX}><Ico n="info" c="nti" /><p>This is a sample plan to show how everything works. Create your own with New plan, or import a CSV or Excel export.</p><button className="btn icon sm" id="note-x" aria-label="Dismiss this note" title="Dismiss for this plan" onClick={dismissNote}><Ico n="x" /></button></div>
      <Toolbar C={C} v={v} />
      <p className="fltsum" id="fltsum" role="status" hidden={rv || !on}>{on ? <>Showing <b>{shown}</b>{` of ${C.order.length} tasks`}<button data-fp="all" onClick={() => setFlt({ ...v.flt, hide: [] })}>Clear</button></> : null}</p>
      {/* The view panels. Each view's surface renders into its panel (web/ARCHITECTURE.md, Port checklist). */}
      <div id="views" tabIndex={-1}>
        <MapView hidden={v.view !== 'map'} />
        <Grid />
        <Gantt />
        <Releases />
      </div>
    </div>
  </main>;
}
