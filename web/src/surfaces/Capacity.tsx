// The Calendar's Capacity tab (#105): the team's sprints, picked one at a time, and per sprint a row per person with
// the story points (SP) planned for them, their OOO working days in it (from the OOO tab, read only), the SP available
// (#106) and completed (#107), and the team's totals. A person whose planned SP no longer fits after OOO is flagged
// (#106): the PM accepts the available number, edits the plan, or keeps it anyway. PMs and admins add, change and delete sprints, set SP (in halves)
// and copy the planned SP from the sprint before; members see the same table read only. The server decides who may
// change what (`can_edit`) and checks it.
import { useState } from 'react';
import { dayNum, holidayDates, isoDay, weekday, workdays } from '../../../shared/dates';
import { holidayYears, overridesOf } from '../state/holidays';
import { calendar } from '../state/ooo';
import { acceptJira, addSprint, capPick, capTable, copyForward, deleteSprint, editSprint, jiraSync, keepAnyway, setSp, sprints, syncJira, type CapRow, type CapTable, type JiraPending, type JiraSync, type Sprint } from '../state/sprints';
import { ago, toast } from '../state/store';
import { IconButton } from '../ui/controls';
import { DateField } from '../ui/DateField';
import { DialogShell } from '../ui/Dialog';
import { NumberField, Select } from '../ui/fields';
import { Ico } from '../ui/Icon';
import { Tip } from '../ui/Tip';
import { dayRange } from './Ooo';
import { Velocity } from './Velocity';
import { pl } from '../model/core';

/** "Sprint 14 · Jan 5 to Jan 16 · 9 working days". */
const sprintLabel = (s: Sprint) => `${s.name} · ${dayRange(s.start, s.end)} · ${pl(s.workdays, 'working day')}`;
/** SP as shown: halves kept, nothing set as a dash. */
export const sp = (v: number | null) => (v === null ? '–' : String(v));

export function Capacity() {
  const list = sprints.use(), table = capTable.use(), cal = calendar.use(), jira = jiraSync.use();
  const [form, setForm] = useState<{ sprint: Sprint | null } | null>(null);
  if (!list || !cal) return <p className="muted">Loading the sprints…</p>;
  const s = table?.sprint, i = s ? list.sprints.findIndex(x => x.id === s.id) : -1, team = list.team_id;
  const go = (k: number) => { const x = list.sprints[i + k]; if (x) capPick.set(x.id) };
  return <section className="cap" aria-label="Capacity">
    <div className="cal-bar" role="toolbar" aria-label="Sprint">
      <IconButton icon="chev-left" className="quiet" id="cap-prev" label="Previous sprint" disabled={i <= 0} onClick={() => go(-1)} />
      {list.sprints.length ? <Select id="cap-sprint" className="cap-pick" aria-label="Sprint" value={String(s?.id ?? '')} onChange={v => capPick.set(+v)}
        options={list.sprints.map(x => ({ v: String(x.id), l: `${x.name} · ${dayRange(x.start, x.end)}${x.totals.flagged ? ` · ${pl(x.totals.flagged, 'person', 'people')} flagged` : ''}` }))} /> : <span className="cap-none">No sprints yet</span>}
      <IconButton icon="chev-right" className="quiet" id="cap-next" label="Next sprint" disabled={i < 0 || i >= list.sprints.length - 1} onClick={() => go(1)} />
      <span className="grow"></span>
      {list.can_edit && s ? <button className="btn" id="cap-edit" onClick={() => setForm({ sprint: s })}><Ico n="pencil" />Edit sprint</button> : null}
      {list.can_edit ? <button className="btn pri" id="cap-add" onClick={() => setForm({ sprint: null })}><Ico n="plus" />Add sprint</button> : null}
    </div>
    {jira && team !== null ? <JiraLine j={jira} team={team} /> : null}
    {team === null ? <p className="hint" id="cap-noteam">You are not on a team yet, so there are no sprints to show. Ask your PM to add you to a team.</p>
      : !list.sprints.length ? <p className="hint" id="cap-empty">{list.can_edit ? 'Add your team\'s first sprint to plan its story points.' : 'Your PM hasn\'t added any sprints yet.'}</p>
      : table ? <><Table t={table} first={i === 0} /><Velocity list={list} today={cal.today} /></> : null}
    {!list.can_edit && team !== null ? <p className="hint" id="cap-ro">Only your team's PM or an admin can change sprints and story points.</p> : null}
    {form && team !== null ? <SprintForm sprint={form.sprint} team={team} last={list.sprints[list.sprints.length - 1]} today={cal.today} onClose={() => setForm(null)} /> : null}
  </section>;
}

/** One pending Jira value, said plainly: "Sam Lee's completed SP in PLAT 1: 6 here, 3 in Jira". */
function pendingText(p: JiraPending) {
  const what = p.field === 'completed_sp' ? `${p.name ?? 'Someone'}'s completed SP in ${p.sprint}` : `${p.sprint}'s ${p.field === 'name' ? 'name' : p.field === 'start' ? 'first day' : 'last day'}`;
  return `${what}: ${p.have ?? 'none'} here, ${p.jira} in Jira`;
}

/** Jira people who match nobody, once each: "Zoe Park (8 SP in 4 sprints)". */
function unmatched(j: JiraSync) {
  const by = new Map<string, { sp: number; n: number }>();
  for (const u of j.unmatched) { const t = by.get(u.who) ?? { sp: 0, n: 0 }; t.sp += u.sp; t.n++; by.set(u.who, t) }
  return [...by].map(([who, t]) => `${who} (${t.sp} SP in ${pl(t.n, 'sprint')})`);
}

/** The Jira sprint sync (#201): when it last ran or why it failed, Sync now for the PM, and the values the PM decides
 * on (Jira's differs from one typed here) and the Jira people who match nobody on the team. */
function JiraLine({ j, team }: { j: JiraSync; team: number }) {
  const [busy, setBusy] = useState(false);
  const run = (f: () => Promise<void>) => { setBusy(true); f().catch((e: Error) => toast(e.message)).finally(() => setBusy(false)) };
  const failed = j.error !== null && (j.ts === null || (j.error_ts ?? 0) >= j.ts);
  return <div className="cap-jira" id="cap-jira">
    <div className="cap-jira-hd">
      <p className="cap-jira-t" id="cap-jira-t" role="status">{j.ts === null ? 'Not synced from Jira yet' : <><Ico n="check" />{`Synced from Jira · ${ago(j.ts)}`}</>}</p>
      {j.can_sync ? <button className="btn sm" id="cap-jira-sync" disabled={busy || !j.enabled} onClick={() => run(() => syncJira(team))}><Ico n="reset" />Sync now</button> : null}
    </div>
    {failed ? <p className="ferr" id="cap-jira-err" role="alert"><Ico n="alert" />{j.error}</p> : !j.enabled ? <p className="hint">Jira is turned off in Settings &gt; Modules &amp; Integrations.</p> : null}
    {j.pending.length ? <details className="cap-jira-list" id="cap-jira-pending">
      <summary className="cap-jira-h"><Ico n="chev-right" c="cv" />{`${pl(j.pending.length, 'value differs', 'values differ')} from Jira. Hand-typed values stay until you use Jira's.`}</summary>
      <ul>{j.pending.map(p => <li key={`${p.sprint_id}:${p.field}:${p.person_id ?? ''}`}><span>{pendingText(p)}</span>
        <button className="btn sm" disabled={busy} aria-label={`Use Jira's value for ${pendingText(p)}`} onClick={() => run(() => acceptJira(team, p))}>Use Jira's</button></li>)}</ul>
    </details> : null}
    {j.unmatched.length ? <p className="hint" id="cap-jira-unmatched">{'Not matched to anyone on the team (by email or name): '
      + unmatched(j).join(', ') + '.'}</p> : null}
    {j.trimmed?.length ? <p className="hint" id="cap-jira-trimmed">{'Ended a day early, because the next Jira sprint starts that day: ' + j.trimmed.map(x => `${x.sprint} (now ends ${x.end})`).join(', ') + '.'}</p> : null}
    {j.skipped.length ? <p className="hint" id="cap-jira-skipped">{'Not imported: ' + j.skipped.map(x => `${x.sprint} (${x.why})`).join(', ') + '.'}</p> : null}
  </div>;
}

function Table({ t, first }: { t: CapTable; first: boolean }) {
  const s = t.sprint, edit = t.can_edit;
  return <div className="cap-box">
    <div className="cap-hd">
      <div className="cap-ttl">
        <h3 id="cap-ttl">{sprintLabel(s)}</h3>
        <p className="cap-sum" id="cap-sum">Planned {t.totals.planned_sp} SP · Available {t.totals.available_sp} SP{t.totals.flagged ? <> · <span className="cap-flagged">{pl(t.totals.flagged, 'person', 'people')} flagged</span></> : null}{t.ended ? ' · Ended' : ''}</p>
      </div>
      {edit ? <Tip tip={first ? 'No sprint before this one to copy from' : 'Copy planned SP from the previous sprint'} wrap={first}>
        <button className="btn sm" id="cap-copy" disabled={first} aria-label="Copy planned SP from the previous sprint" onClick={() => copyForward(s).catch((e: Error) => toast(e.message))}><Ico n="copy" />Copy last sprint's plan</button>
      </Tip> : null}
    </div>
    <div className="cap-scroll">
      <table className="cap-t" id="cap-table" aria-labelledby="cap-ttl">
        <thead><tr>
          <th scope="col" className="cap-who">Person</th><th scope="col">Planned SP</th><th scope="col">OOO days</th><th scope="col">Available SP</th><th scope="col">Completed SP</th>
        </tr></thead>
        <tbody>{t.rows.map(r => <Row key={r.person_id} s={s} r={r} edit={edit} />)}</tbody>
        <tfoot><tr>
          <th scope="row" className="cap-who">Team total</th>
          <td id="cap-total">{t.totals.planned_sp}</td><td></td><td id="cap-av-total">{t.totals.available_sp}</td><td id="cap-done-total">{t.totals.completed_sp}</td>
        </tr></tfoot>
      </table>
    </div>
  </div>;
}

function Row({ s, r, edit }: { s: Sprint; r: CapRow; edit: boolean }) {
  const fail = (e: Error) => toast(e.message);
  const field = (k: 'planned_sp' | 'completed_sp', label: string) => {
    if (!edit) return sp(r[k]);
    const commit = (v: string) => {
      const n = v.trim() === '' ? null : Number(v);
      if (n !== null && (!Number.isFinite(n) || n < 0 || !Number.isInteger(n * 2))) { toast('Story points are whole or half numbers, 0 or more.'); return }
      // Lowering a flagged plan is Edit: the full SP stays what available is counted from.
      if (n !== r[k]) setSp(s, r, k, n, k === 'planned_sp' && r.flag !== '' && n !== null && n < r.planned_sp!).catch(fail);
    };
    return <NumberField className="cap-n" value={r[k] === null ? '' : String(r[k])} min={0} max={999} step={0.5} aria-label={`${label}, ${r.name}`} data-k={k} onCommit={commit} />;
  };
  const days = `${r.ooo_days} ${r.ooo_days === 1 ? 'day' : 'days'} off`;
  const av = r.flag === '' ? sp(r.available_sp)
    : <div className="cap-flag">
      <Tip tip={`${r.planned_sp} SP planned, ${r.available_sp} available after ${days}`}><span className="cap-flag-t" tabIndex={0}>{r.available_sp} available<span className="cap-flag-d">{days}</span></span></Tip>
      {edit ? <span className="cap-acts">
        <button className="btn sm" data-act="accept" aria-label={`Accept ${r.available_sp} SP for ${r.name}`} onClick={() => setSp(s, r, 'planned_sp', r.available_sp, true).catch(fail)}><Ico n="check" />Accept</button>
        <button className="btn sm quiet" data-act="edit" aria-label={`Edit ${r.name}'s planned SP`} onClick={e => (e.currentTarget.closest('tr')?.querySelector('input[data-k=planned_sp]') as HTMLInputElement | null)?.select()}><Ico n="pencil" />Edit</button>
        {r.flag === 'open' ? <button className="btn sm quiet" data-act="keep" aria-label={`Keep ${r.planned_sp} SP for ${r.name} anyway`} onClick={() => keepAnyway(s, r, true).catch(fail)}><Ico n="flag" />Keep anyway</button>
          : <button className="btn sm quiet" data-act="unkeep" aria-label={`Flag ${r.name} again`} onClick={() => keepAnyway(s, r, false).catch(fail)}><Ico n="undo" />Kept · undo</button>}
      </span> : r.flag === 'ack' ? <span className="cap-flag-d">Kept by the PM</span> : null}
    </div>;
  return <tr data-person={r.person_id} data-flag={r.flag || undefined} className={r.flag ? 'cap-' + r.flag : undefined}>
    <th scope="row" className="cap-who">{r.name}{r.in_team ? null : <span className="ooo-you"> (moved team)</span>}{r.flag === 'open' ? <span className="cap-chip"><Ico n="flag" />Short</span> : null}</th>
    <td>{field('planned_sp', 'Planned SP')}</td>
    <td className="cap-ooo">{r.ooo_days || '–'}</td>
    <td className="cap-av">{av}</td>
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
  const [first] = useState({ name, start, end }), dirty = name !== first.name || start !== first.start || end !== first.end;
  const run = async (f: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await f(); onClose() } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  };
  const save = () => {
    if (!name.trim() || !start || !end) { setErr('Give the sprint a name, a first and a last day.'); return }
    const f = { name: name.trim(), start, end };
    void run(() => (sprint ? editSprint(sprint, f) : addSprint(team, f)));
  };
  return <DialogShell open onClose={onClose} className="ooo-dlg" id="sp-dlg" labelledBy="sp-h" dismiss="form" dirty={dirty}>
    <h2 id="sp-h">{sprint ? `Change ${sprint.name}` : 'Add sprint'}</h2>
    <form onSubmit={e => { e.preventDefault(); save() }}>
      <label className="field">Name<input id="sp-name" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="ooo-dates">
        <DateField id="sp-start" label="First day" value={start} clearable={false} onChange={v => { setStart(v); if (v && end && end < v) setEnd(v) }} />
        <DateField id="sp-end" label="Last day" value={end} min={start || undefined} clearable={false} onChange={setEnd} />
      </div>
      <p className="hint" id="sp-days" aria-live="polite">{start && end && end >= start ? `${pl(workdays(start, end, holidayDates(start, end, ov)), 'working day')}: Monday to Friday, without holidays.` : 'Monday to Friday, without holidays.'} Sprints can't overlap.</p>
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
