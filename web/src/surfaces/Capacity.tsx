// The Calendar's Capacity tab (#105): the team's sprints, picked one at a time, and per sprint a row per person with
// the story points (SP) planned for them, their OOO working days in it (from the OOO tab, read only), the SP available
// (#106) and completed (#107), and the team's totals. PMs and admins add, change and delete sprints, set SP (in halves)
// and copy the planned SP from the sprint before; members see the same table read only. The server decides who may
// change what (`can_edit`) and checks it.
import { useState } from 'react';
import { dayNum, holidayDates, isoDay, weekday, workdays } from '../../../shared/dates';
import { holidayYears, overridesOf } from '../state/holidays';
import { calendar } from '../state/ooo';
import { addSprint, capPick, capTable, copyForward, deleteSprint, editSprint, setSp, sprints, type CapRow, type CapTable, type Sprint } from '../state/sprints';
import { toast } from '../state/store';
import { IconButton } from '../ui/controls';
import { DateField } from '../ui/DateField';
import { DialogShell } from '../ui/Dialog';
import { NumberField, Select } from '../ui/fields';
import { Ico } from '../ui/Icon';
import { dayRange } from './Ooo';

/** "9 working days". */
const workText = (n: number) => `${n} working ${n === 1 ? 'day' : 'days'}`;
/** "Sprint 14 · Jan 5 to Jan 16 · 9 working days". */
export const sprintLabel = (s: Sprint) => `${s.name} · ${dayRange(s.start, s.end)} · ${workText(s.workdays)}`;
/** SP as shown: halves kept, nothing set as a dash. */
export const sp = (v: number | null) => (v === null ? '–' : String(v));

export function Capacity() {
  const list = sprints.use(), table = capTable.use(), cal = calendar.use();
  const [form, setForm] = useState<{ sprint: Sprint | null } | null>(null);
  if (!list || !cal) return <p className="muted">Loading the sprints…</p>;
  const s = table?.sprint, i = s ? list.sprints.findIndex(x => x.id === s.id) : -1, team = list.team_id;
  const go = (k: number) => { const x = list.sprints[i + k]; if (x) capPick.set(x.id) };
  return <section className="cap" aria-label="Capacity">
    <div className="cal-bar" role="toolbar" aria-label="Sprint">
      <IconButton icon="chev-left" className="quiet" id="cap-prev" label="Previous sprint" disabled={i <= 0} onClick={() => go(-1)} />
      {list.sprints.length ? <Select id="cap-sprint" className="cap-pick" aria-label="Sprint" value={String(s?.id ?? '')} onChange={v => capPick.set(+v)}
        options={list.sprints.map(x => ({ v: String(x.id), l: `${x.name} · ${dayRange(x.start, x.end)}` }))} /> : <span className="cap-none">No sprints yet</span>}
      <IconButton icon="chev-right" className="quiet" id="cap-next" label="Next sprint" disabled={i < 0 || i >= list.sprints.length - 1} onClick={() => go(1)} />
      <span className="grow"></span>
      {list.can_edit && s ? <button className="btn" id="cap-edit" onClick={() => setForm({ sprint: s })}><Ico n="pencil" />Edit sprint</button> : null}
      {list.can_edit ? <button className="btn pri" id="cap-add" onClick={() => setForm({ sprint: null })}><Ico n="plus" />Add sprint</button> : null}
    </div>
    {team === null ? <p className="hint" id="cap-noteam">You are not on a team yet, so there are no sprints to show. Ask your PM to add you to a team.</p>
      : !list.sprints.length ? <p className="hint" id="cap-empty">{list.can_edit ? 'Add your team\'s first sprint to plan its story points.' : 'Your PM hasn\'t added any sprints yet.'}</p>
      : table ? <Table t={table} first={i === 0} /> : null}
    {!list.can_edit && team !== null ? <p className="hint" id="cap-ro">Only your team's PM or an admin can change sprints and story points.</p> : null}
    {form && team !== null ? <SprintForm sprint={form.sprint} team={team} last={list.sprints[list.sprints.length - 1]} today={cal.today} onClose={() => setForm(null)} /> : null}
  </section>;
}

function Table({ t, first }: { t: CapTable; first: boolean }) {
  const s = t.sprint, edit = t.can_edit;
  return <>
    <div className="cap-hd">
      <h3 className="cap-ttl" id="cap-ttl">{sprintLabel(s)}</h3>
      {edit ? <button className="btn sm" id="cap-copy" disabled={first} onClick={() => copyForward(s).catch((e: Error) => toast(e.message))}><Ico n="copy" />Copy planned SP from the previous sprint</button> : null}
    </div>
    <div className="cap-scroll">
      <table className="cap-t" id="cap-table" aria-labelledby="cap-ttl">
        <thead><tr>
          <th scope="col" className="cap-who">Person</th><th scope="col">Planned SP</th><th scope="col">OOO days</th><th scope="col">Available SP</th><th scope="col">Completed SP</th>
        </tr></thead>
        <tbody>{t.rows.map(r => <Row key={r.person_id} s={s} r={r} edit={edit} />)}</tbody>
        <tfoot><tr>
          <th scope="row" className="cap-who">Team total</th>
          <td id="cap-total">{t.totals.planned_sp}</td><td></td><td></td><td id="cap-done-total">{t.totals.completed_sp}</td>
        </tr></tfoot>
      </table>
    </div>
  </>;
}

function Row({ s, r, edit }: { s: Sprint; r: CapRow; edit: boolean }) {
  const field = (k: 'planned_sp' | 'completed_sp', label: string) => {
    if (!edit) return sp(r[k]);
    const commit = (v: string) => {
      const n = v.trim() === '' ? null : Number(v);
      if (n !== null && (!Number.isFinite(n) || n < 0 || !Number.isInteger(n * 2))) { toast('Story points are whole or half numbers, 0 or more.'); return }
      if (n !== r[k]) setSp(s, r, k, n).catch((e: Error) => toast(e.message));
    };
    return <NumberField className="cap-n" value={r[k] === null ? '' : String(r[k])} min={0} max={999} step={0.5} aria-label={`${label}, ${r.name}`} data-k={k} onCommit={commit} />;
  };
  return <tr data-person={r.person_id}>
    <th scope="row" className="cap-who">{r.name}{r.in_team ? null : <span className="ooo-you"> (moved team)</span>}</th>
    <td>{field('planned_sp', 'Planned SP')}</td>
    <td className="cap-ooo">{r.ooo_days || '–'}</td>
    <td className="cap-av">–</td>
    <td>{field('completed_sp', 'Completed SP')}</td>
  </tr>;
}

/** The day `k` days after `d`. */
const addDays = (d: string, k: number) => isoDay(dayNum(d)! + k);
/** The Monday on or after `d`. */
const monday = (d: string) => { const n = dayNum(d)!; return isoDay(n + (7 - weekday(n)) % 7) };

function SprintForm({ sprint, team, last, today, onClose }: { sprint: Sprint | null; team: number; last: Sprint | undefined; today: string; onClose: () => void }) {
  // A new sprint follows the last one: the next number, from the Monday after it, two weeks long.
  const n = last && /(\d+)\s*$/.exec(last.name), start0 = last ? monday(addDays(last.end, 1)) : monday(today);
  const [name, setName] = useState(sprint?.name ?? (n ? last.name.replace(/\d+\s*$/, String(+n[1]! + 1)) : 'Sprint 1'));
  const [start, setStart] = useState(sprint?.start ?? start0), [end, setEnd] = useState(sprint?.end ?? addDays(start0, 11));
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), ov = overridesOf(holidayYears.use());
  const run = async (f: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await f(); onClose() } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  };
  const save = () => {
    if (!name.trim() || !start || !end) { setErr('Give the sprint a name, a first and a last day.'); return }
    const f = { name: name.trim(), start, end };
    void run(() => (sprint ? editSprint(sprint, f) : addSprint(team, f)));
  };
  return <DialogShell open onClose={onClose} className="ooo-dlg" id="sp-dlg" labelledBy="sp-h">
    <h2 id="sp-h">{sprint ? `Change ${sprint.name}` : 'Add sprint'}</h2>
    <form onSubmit={e => { e.preventDefault(); save() }}>
      <label className="field">Name<input id="sp-name" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="ooo-dates">
        <DateField id="sp-start" label="First day" value={start} clearable={false} onChange={v => { setStart(v); if (v && end && end < v) setEnd(v) }} />
        <DateField id="sp-end" label="Last day" value={end} min={start || undefined} clearable={false} onChange={setEnd} />
      </div>
      <p className="hint" id="sp-days" aria-live="polite">{start && end && end >= start ? `${workText(workdays(start, end, holidayDates(start, end, ov)))}: Monday to Friday, without holidays.` : 'Monday to Friday, without holidays.'} Sprints can't overlap.</p>
      {err ? <p className="ferr" id="sp-err" role="alert">{err}</p> : null}
      <div className="btns">
        {sprint ? <button type="button" className="btn danger" id="sp-del" disabled={busy} onClick={() => void run(() => deleteSprint(sprint))}><Ico n="trash" />Delete</button> : null}
        <span className="grow"></span>
        <button type="button" className="btn" id="sp-cancel" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn pri" id="sp-save" disabled={busy}>{sprint ? 'Save' : 'Add'}</button>
      </div>
    </form>
  </DialogShell>;
}
