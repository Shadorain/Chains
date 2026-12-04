// Plan settings in the drawer. Ported from editor.js (calForm, mapSet).
import { fd, dn, okd, okUrl, tkKey, todayIso, TWMAX, TWMIN } from '../model/core';
import type { Plan } from '../model/types';
import { mutate } from '../state/store';
import { Ico } from '../ui/Icon';
import { LiveSync } from './Sync';
import { PanelHeader } from '../ui/controls';
import { CommitInput, J } from './edparts';
import { closeEditor } from './Editor';

// ------------------------------------------------------------------ Plan settings
export function PlanSettings({ S, openSettings }: { S: Plan; openSettings: () => void }) {
  const k = S.itemIds === 'key', tu = S.ticketUrl || '', a = okUrl(tu), ex = S.items.map(tkKey).find(x => x && !okUrl(x)) || 'UDM-123';
  const tw = S.taskW, kl = S.taskLabel === 'key', n = Object.keys(S.stepW || {}).length;
  const set = (fn: (S: Plan) => void) => mutate(fn);
  return <>
    <PanelHeader title="Plan settings" close={{ label: 'Close plan settings', 'data-act': 'close', onClick: closeEditor }} />
    <p className="dsay scope"><Ico n="info" /><span>{'These settings apply to everyone who uses this plan. Your name, theme and map preferences are in '}<button className="lnk inl" data-appset="" onClick={openSettings}>Settings</button>{' at the bottom of the sidebar.'}</span></p>
    <p className="dsay">Late starts, overdue work and risks are worked out as of the status date.</p>
    <label className="field">Status date{S.cal.asof ? null : <span className="muted">{` · blank, so it uses today (${fd(dn(todayIso())!)})`}</span>}<CommitInput id="c-asof" data-cf="asof" type="date" value={S.cal.asof} onCommit={v => set(S => { S.cal.asof = okd(v) })} /></label>
    <p className="hint">{S.cal.asof ? <button className="lnk" data-act="asof-today" onClick={() => { set(S => { S.cal.asof = '' }); document.getElementById('c-asof')?.focus() }}>Use today instead</button> : 'Leave it blank to follow today\'s date.'}</p>
    <label className="field">Item IDs<select id="c-ids" data-pf="itemIds" value={k ? 'key' : 'outline'} onChange={e => { const v = e.target.value; set(S => { S.itemIds = v === 'key' ? 'key' : 'outline' }) }}><option value="outline">Outline numbers (1.2.3)</option><option value="key">Ticket keys (UDM-123)</option></select></label>
    <p className="hint">With ticket keys, features and tasks show their ticket key in place of the outline number. Ones without a key keep their number. Objectives, milestones and external items always keep theirs.</p>
    <label className="field">Ticket link address<CommitInput id="c-tku" data-pf="ticketUrl" type="url" value={tu} aria-invalid={tu && !a ? true : undefined} placeholder="e.g. https://jira.example/browse/" autoComplete="off" onCommit={v => set(S => { S.ticketUrl = v.trim() })} /></label>
    <p className="hint">{J(a ? `Ticket keys open in a new tab. For example, ${ex} opens ${a + encodeURIComponent(ex)}` : tu ? [<span className="ferr">Only http:// and https:// addresses work.</span>, ' Ticket keys stay plain text until this is fixed'] : 'With an address, each ticket key becomes a link to the address plus the key. Leave it blank to keep keys as plain text', '. An item\'s custom ticket link always takes priority.')}</p>
    <h3>Map layout</h3>
    <label className="field" style={{ marginTop: 0 }}>Task box width<select id="c-tw" data-pf="taskW" value={tw ? 'fixed' : 'fill'} onChange={e => { const v = e.target.value; set(S => { S.taskW = v === 'fixed' ? S.taskW || 140 : null }) }}><option value="fill">Fill the step</option><option value="fixed">Fixed</option></select></label>
    {tw ? <label className="field">Width in pixels<CommitInput id="c-twpx" data-pf="taskWpx" type="number" min={String(TWMIN)} max={String(TWMAX)} step="10" inputMode="numeric" value={String(tw)} onCommit={v => { const x = Math.round(+v); if (v !== '' && Number.isFinite(x)) set(S => { S.taskW = Math.min(TWMAX, Math.max(TWMIN, x)) }) }} /></label> : null}
    <p className="hint">{tw ? `Every task bar on the map is ${tw}px wide (${TWMIN} to ${TWMAX}), at the start of its step. Widen a step to make room for lines after its bars.` : 'Task bars on the map stretch to the width of their step.'}</p>
    <label className="field">Task box shows<select id="c-tl" data-pf="taskLabel" value={kl ? 'key' : 'full'} onChange={e => { const v = e.target.value; set(S => { S.taskLabel = v === 'key' ? 'key' : 'full' }) }}><option value="full">ID and name</option><option value="key">Ticket key only</option></select></label>
    <p className="hint">{kl ? 'Task bars on the map show just their ticket key, or their ID when they have no key. The name is in the bar\'s tooltip and everywhere else.' : 'Task bars on the map show their ID and name.'}</p>
    <div className="field">Step widths</div><p className="hint">{`${n ? `${n} ${n === 1 ? 'step has its' : 'steps have their'} own width. ` : 'Every step uses the default width. '}Drag a step's right edge on the map to resize just that step, or Shift+drag to resize all of them.`}</p>
    <div className="btns"><button className="btn" data-act="st-reset" disabled={!n} onClick={() => set(S => { S.stepW = {} })}>Reset step widths</button></div>
    <LiveSync />
  </>;
}
