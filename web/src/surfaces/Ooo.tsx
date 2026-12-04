// The Calendar's OOO tab (#103): the month as a grid, one row per person in the team and one column per day, weekends
// shaded and the team's holidays (#104) marked on every row. Drag across your own row (or, as a PM or admin, anyone's
// in your team) or use Add OOO to mark days out; click a block to change or delete it. The server decides who may
// change what (`can_edit`). On a phone the grid scrolls sideways under the names. Floating holidays (#149): an entry's
// type is Out of office or Floating holiday (the form, or right-click a block); each row shows what's left this year,
// and from 1 November a reminder names who still has days to use.
import { useEffect, useState, type PointerEvent as RPointerEvent } from 'react';
import { dayNum, holidayDates, holidays, isoDay, weekday, workdays } from '../../../shared/dates';
import { holidayYears, overridesOf } from '../state/holidays';
import { addOoo, calendar, calPick, deleteOoo, editOoo, oooCapNote, showCal, showView, type CalData, type CalPerson, type FloatBalance, type OooEntry, type OooKind } from '../state/ooo';
import { people } from '../state/team';
import { HolidaysDialog } from './Holidays';
import { IconButton, Segmented } from '../ui/controls';
import { DateField } from '../ui/DateField';
import { DialogShell } from '../ui/Dialog';
import { Select } from '../ui/fields';
import { Ico } from '../ui/Icon';
import { Tip } from '../ui/Tip';
import { DOW, MONTHS, pl } from '../model/core';
import { dayAtCells, oooDrag, pressBlock, withDrag } from './oooDrag';
import { OooMonth, whoColor } from './OooMonth';

const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const short = (s: string) => SHORT.format(new Date(s + 'T00:00:00Z'));
/** "Dec 1" or "Dec 1 to Dec 5". */
export const dayRange = (a: string, b: string) => (a === b ? short(a) : `${short(a)} to ${short(b)}`);
/** YYYY-MM moved by k months. */
export const addMonth = (m: string, k: number) => { const [y, n] = m.split('-').map(Number); return new Date(Date.UTC(y!, n! - 1 + k, 1)).toISOString().slice(0, 7) };
const monthLabel = (m: string) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
/** The Team grid's day under the pointer: its header cells span the columns. */
const teamDayAt = dayAtCells(() => [...document.querySelectorAll<HTMLElement>('#ooo-grid thead th[data-date]')]);

/** While a block is dragged (#189): its new days and working days, or why it can't go there. */
export function DragHint() {
  const pv = oooDrag.use();
  return pv ? <p className={'ooo-hint' + (pv.bad ? ' bad' : '')} id="ooo-hint" role="status">{pv.hint}</p> : null;
}

/** What the form edits: a new entry for a person, or an existing one. */
export interface Form { person: number; start: string; end: string; entry: OooEntry | null }

export function Ooo() {
  const data = calendar.use(), pick = calPick.use(), ps = people.use();
  const [form, setForm] = useState<Form | null>(null), [holOpen, setHolOpen] = useState(false);
  const [drag, setDrag] = useState<{ person: number; a: string; b: string } | null>(null);
  // A drag ends wherever the button is let go, so the form opens from a window listener.
  useEffect(() => {
    if (!drag) return;
    const up = () => { const [s, e] = drag.a < drag.b ? [drag.a, drag.b] : [drag.b, drag.a]; setDrag(null); setForm({ person: drag.person, start: s, end: e, entry: null }) };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, [drag]);
  if (!data || !ps) return <p className="muted">Loading the calendar…</p>;
  const mine = data.people.filter(p => p.can_edit), me = ps.me;
  const teams = me.role === 'admin' ? ps.teams : [];
  const add = () => { const own = mine.find(p => p.id === me.id) ?? mine[0]!; const d = pick.month === data.today.slice(0, 7) ? data.today : pick.month + '-01'; setForm({ person: own.id, start: d, end: d, entry: null }) };
  const adder = (mine.find(p => p.id === me.id) ?? mine[0])?.id ?? null;
  return <section className="ooo" aria-label="Out of office">
    <div className="cal-bar" role="toolbar" aria-label="Month">
      <IconButton icon="chev-left" className="quiet" id="cal-prev" label="Previous month" onClick={() => showCal({ month: addMonth(pick.month, -1) })} />
      <h3 className="cal-month" id="cal-month" aria-live="polite">{monthLabel(pick.month)}</h3>
      <IconButton icon="chev-right" className="quiet" id="cal-next" label="Next month" onClick={() => showCal({ month: addMonth(pick.month, 1) })} />
      <button className="btn sm" id="cal-today" disabled={pick.month === data.today.slice(0, 7)} onClick={() => showCal({ month: data.today.slice(0, 7) })}>Today</button>
      <Segmented id="cal-view" aria-label="View" attr="data-view" value={pick.view} onPick={showView} choices={[{ v: 'team', label: 'Team', tip: 'Everyone in rows, a column a day' }, { v: 'month', label: 'Month', tip: 'Weeks as rows, OOO as bars' }]} />
      {teams.length > 1 ? <Select id="cal-team" className="cal-team" aria-label="Team" value={String(data.team_id ?? '')} onChange={v => showCal({ team: v ? +v : null })}
        options={[...(me.team_id === null ? [{ v: '', l: 'Just me' }] : []), ...teams.map(t => ({ v: String(t.id), l: t.name }))]} /> : null}
      <span className="grow"></span>
      <button className="btn" id="hol-btn" onClick={() => setHolOpen(true)}><Ico n="flag" />Holidays</button>
      <button className="btn pri" id="ooo-add" disabled={!mine.length} onClick={add}><Ico n="plus" />Add OOO</button>
    </div>
    {me.team_id === null && data.team_id === null ? <p className="hint" id="ooo-noteam">You are not on a team yet, so only your own days show. Ask your PM to add you to a team.</p> : null}
    <CapNote data={data} meId={me.id} />
    <Remind data={data} meId={me.id} />
    <div className="ooo-wrap"><DragHint />{pick.view === 'month'
      ? <OooMonth data={data} month={pick.month} meId={me.id} adder={adder} drag={drag} setDrag={setDrag} open={setForm} />
      : <Grid data={data} month={pick.month} drag={drag} setDrag={setDrag} open={setForm} meId={me.id} />}</div>
    {form ? <OooForm key={form.entry?.id ?? 'new'} form={form} people={mine} data={data} onClose={() => setForm(null)} /> : null}
    {holOpen ? <HolidaysDialog year={+pick.month.slice(0, 4)} onClose={() => setHolOpen(false)} /> : null}
  </section>;
}

/** After an OOO change that moved someone's capacity (#106): "This reduces your Sprint 14 capacity from 10 to 7 SP". */
function CapNote({ data, meId }: { data: CalData; meId: number }) {
  const n = oooCapNote.use();
  if (!n) return null;
  const whose = n.person === meId ? 'your' : `${data.people.find(p => p.id === n.person)?.name ?? 'their'}'s`;
  const text = n.moves.map(m => `${m.to < m.from ? 'reduces' : 'raises'} ${whose} ${m.sprint} capacity from ${m.from} to ${m.to} SP`).join(', and ');
  return <div className="ooo-capnote" role="status" id="ooo-capnote">
    <Ico n="alert" /><p>This {text}.</p>
    <IconButton icon="x" className="quiet sm" label="Dismiss" onClick={() => oooCapNote.set(null)} />
  </div>;
}

/** "1 floating holiday" / "2 floating holidays". */
export const floatDays = (n: number) => `${n} floating ${n === 1 ? 'holiday' : 'holidays'}`;
const byDay = (d: string) => short(d).replace(/^(\w+) 0?/, '$1 ');

/** From 1 November (#149): "1 floating holiday left, use by Dec 31", and for a PM or admin, who on the team still has
 * days. Nothing carries into next year. */
function Remind({ data, meId }: { data: CalData; meId: number }) {
  const r = data.floating?.reminder;
  if (!r) return null;
  const own = r.people.find(p => p.person_id === meId), others = r.people.filter(p => p.person_id !== meId), by = byDay(r.by);
  return <div className="ooo-capnote fl-remind" role="status" id="fl-remind">
    <Ico n="sun" /><p>
      {own ? <>{`${floatDays(own.left)} left, use by ${by}. They don't carry over to ${r.year + 1}.`}</> : null}
      {own && others.length ? ' ' : null}
      {others.length ? `Still to use by ${by}: ${others.map(p => `${p.name} (${p.left})`).join(', ')}.` : null}
    </p>
  </div>;
}

function Grid({ data, month, drag, setDrag, open, meId }: { data: CalData; month: string; drag: { person: number; a: string; b: string } | null; setDrag: (d: { person: number; a: string; b: string } | null) => void; open: (f: Form) => void; meId: number }) {
  // The month's days (the data may be the Month view's wider range for a moment after switching).
  const lo = dayNum(month + '-01')!, days: number[] = [];
  for (let n = lo; isoDay(n).startsWith(month); n++) days.push(n);
  // The same rule as the server's (shared/dates.ts), with the admins' changes for the years loaded.
  const hol = new Map(holidays(+month.slice(0, 4), overridesOf(holidayYears.use())).map(h => [h.date, h.name]));
  const cls = (n: number) => [weekday(n) > 4 && 'wk', hol.has(isoDay(n)) && 'hol', isoDay(n) === data.today && 'tdy'].filter(Boolean).join(' ') || undefined;
  return <div className="ooo-scroll">
    <table className="ooo-g" id="ooo-grid" aria-label={`Out of office, ${monthLabel(month)}`}>
      <thead><tr>
        <th scope="col" className="ooo-who">Person</th>
        {days.map(n => {
          const d = isoDay(n), name = hol.get(d), lbl = `${DOW[weekday(n)]} ${+d.slice(8)}${d === data.today ? ', today' : ''}${name ? ', ' + name : ''}`;
          const th = <th key={n} scope="col" className={cls(n)} data-date={d} aria-label={lbl}><span className="ooo-dw">{DOW[weekday(n)]![0]}</span><span className="ooo-dn">{+d.slice(8)}</span></th>;
          return name ? <Tip key={n} tip={name}>{th}</Tip> : th;
        })}
      </tr></thead>
      <tbody>{data.people.map(p => <Row key={p.id} p={p} you={p.id === meId} fl={data.floating?.people.find(b => b.person_id === p.id)} year={data.floating?.year ?? 0} days={days} cls={cls} hol={hol} ooo={data.ooo.filter(o => o.person_id === p.id)} drag={drag?.person === p.id ? drag : null} setDrag={setDrag} open={open} />)}</tbody>
    </table>
  </div>;
}

function Row({ p, you, fl, year, days, cls, hol, ooo, drag, setDrag, open }: {
  p: CalPerson; you: boolean; fl: FloatBalance | undefined; year: number; days: number[]; cls: (n: number) => string | undefined; hol: ReadonlyMap<string, string>; ooo: OooEntry[]; drag: { a: string; b: string } | null;
  setDrag: (d: { person: number; a: string; b: string } | null) => void; open: (f: Form) => void;
}) {
  const [da, db] = drag ? (drag.a < drag.b ? [drag.a, drag.b] : [drag.b, drag.a]) : ['', ''];
  // Mouse only: on a touch screen the grid scrolls, and Add OOO is the way in.
  const down = (d: string) => (e: RPointerEvent) => { if (p.can_edit && e.button === 0 && e.pointerType === 'mouse') { e.preventDefault(); setDrag({ person: p.id, a: d, b: d }) } };
  // A block being dragged (#189) is drawn at its new days, even in a month the drag turned to; one that would
  // overlap stays put, marked.
  const pv = oooDrag.use(), shown = withDrag(ooo, pv, p.id);
  const whose = you ? 'your' : `${p.name}'s`;
  const cells = [];
  for (let i = 0; i < days.length; i++) {
    const n = days[i]!, d = isoDay(n), o = shown.find(x => x.start <= d && x.end >= d);
    if (o) {
      const last = Math.min(dayNum(o.end)!, days[days.length - 1]!), span = last - n + 1, real = ooo.find(x => x.id === o.id) ?? pv!.o;
      const fh = o.kind === 'floating', what = fh ? 'Floating holiday' + (o.note ? ` (${o.note})` : '') : o.note || 'Out of office';
      const lbl = `${p.name}: ${what}, ${dayRange(o.start, o.end)}, ${pl(o.workdays, 'working day')}`, txt = <>{fh ? <Ico n="sun" /> : null}<span className="ooo-bt">{o.note || (fh ? 'Floating' : 'OOO')}</span></>;
      const cl = (fh ? ' fl' : '') + (fh && span === 1 ? ' one' : '') + (pv?.id === o.id ? (pv.bad ? ' dragging bad' : ' dragging') : '');
      cells.push(<td key={n} colSpan={span} className="ooo-c">
        <Tip tip={pv ? undefined : lbl}>{p.can_edit
          ? <button className={'ooo-b mv' + cl} data-ooo={o.id} data-kind={o.kind} aria-label={lbl + '. Change or delete'} onPointerDown={e => pressBlock(e, real, whose, teamDayAt)} onClick={() => open({ person: p.id, start: real.start, end: real.end, entry: real })}>
            <span className="ooo-h l" data-edge="start" aria-hidden="true"></span>{txt}<span className="ooo-h r" data-edge="end" aria-hidden="true"></span></button>
          : <span className={'ooo-b ro' + cl} data-ooo={o.id} data-kind={o.kind} role="img" tabIndex={0} aria-label={lbl}>{txt}</span>}</Tip>
      </td>);
      i += span - 1;
      continue;
    }
    const c = [cls(n), drag && d >= da && d <= db && 'drag'].filter(Boolean).join(' ') || undefined;
    // A holiday names itself on hover in every row (the shared data-tip layer: a month has a hundred or more cells).
    cells.push(<td key={n} className={c} data-date={d} data-tip={hol.get(d)} onPointerDown={down(d)} onPointerEnter={() => { if (drag) setDrag({ person: p.id, a: drag.a, b: d }) }}></td>);
  }
  return <tr data-person={p.id} className={p.can_edit ? 'can' : undefined}>
    <th scope="row" className="ooo-who"><span className="ooo-nm"><span className="who-dot" style={{ background: whoColor(p.id) }}></span>{p.name}{you ? <span className="ooo-you"> (you)</span> : null}</span>
      {fl && (fl.allowance || fl.used) ? <span className="ooo-fl" data-fl={fl.left}><Ico n="sun" /><span className="ooo-lg">Floating: </span><span className="ooo-fln">{`${fl.left} of ${fl.allowance}`}</span> left<span className="ooo-lg">{` (${year})`}</span></span> : null}</th>
    {cells}
  </tr>;
}

function OooForm({ form, people: ps, data, onClose }: { form: Form; people: CalPerson[]; data: CalData; onClose: () => void }) {
  const [kind, setKind] = useState<OooKind>(form.entry?.kind ?? 'ooo');
  const [person, setPerson] = useState(form.person), [start, setStart] = useState(form.start), [end, setEnd] = useState(form.end);
  const [note, setNote] = useState(form.entry?.note ?? ''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const dirty = kind !== (form.entry?.kind ?? 'ooo') || person !== form.person || start !== form.start || end !== form.end || note !== (form.entry?.note ?? '');
  const who = ps.find(p => p.id === person)?.name ?? '', ov = overridesOf(holidayYears.use());
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true); setErr('');
    try { await f(); onClose() } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  };
  const save = () => {
    if (!start || !end) { setErr('Pick the first and the last day.'); return }
    void run(() => (form.entry ? editOoo(form.entry, { start, end, note, kind }) : addOoo(person, { start, end, note, kind })));
  };
  const title = form.entry ? `Change ${who}'s OOO` : 'Add OOO';
  return <DialogShell open onClose={onClose} className="ooo-dlg" id="ooo-dlg" labelledBy="ooo-h" dismiss="form" dirty={dirty}>
    <h2 id="ooo-h">{title}</h2>
    <form onSubmit={e => { e.preventDefault(); save() }}>
      {!form.entry && ps.length > 1 ? <label className="field">Who<Select id="ooo-who" value={String(person)} onChange={v => setPerson(+v)} options={ps.map(p => ({ v: String(p.id), l: p.name }))} /></label> : null}
      <div className="ooo-dates">
        <DateField id="ooo-start" label="First day" value={start} clearable={false} onChange={v => { setStart(v); if (v && end && end < v) setEnd(v) }} />
        <DateField id="ooo-end" label="Last day" value={end} min={start || undefined} clearable={false} onChange={setEnd} />
      </div>
      {data.floating || kind === 'floating' ? <label className="field">Type<Select id="ooo-kind" value={kind} onChange={v => setKind(v as OooKind)}
        options={[{ v: 'ooo', l: 'Out of office' }, { v: 'floating', l: 'Floating holiday' }]} /></label> : null}
      {kind === 'floating' ? <FloatLeft data={data} person={person} start={start} /> : null}
      <p className="hint" id="ooo-days" aria-live="polite">{start && end && end >= start ? `${pl(workdays(start, end, holidayDates(start, end, ov)), 'working day')}. Full days only; weekends and holidays don't count.` : 'Full days only; weekends and holidays don\'t count.'}</p>
      <label className="field">Note (optional)<input id="ooo-note" maxLength={80} placeholder="Vacation, Training…" value={note} onChange={e => setNote(e.target.value)} /></label>
      {err ? <p className="ferr" id="ooo-err" role="alert">{err}</p> : null}
      <div className="btns">
        {form.entry ? <button type="button" className="btn danger" id="ooo-del" disabled={busy} onClick={() => void run(() => deleteOoo(form.entry!))}><Ico n="trash" />Delete</button> : null}
        <span className="grow"></span>
        <button type="button" className="btn" id="ooo-cancel" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn pri" id="ooo-save" disabled={busy}>{form.entry ? 'Save' : 'Add'}</button>
      </div>
    </form>
  </DialogShell>;
}

/** In the form, for a floating holiday: what the person has left in the year the month shows. */
function FloatLeft({ data, person, start }: { data: CalData; person: number; start: string }) {
  const b = data.floating?.people.find(x => x.person_id === person);
  if (!b || (start && +start.slice(0, 4) !== data.floating!.year)) return null;
  return <p className="hint" id="ooo-fl-left">{`${b.name} has ${b.left} of ${floatDays(b.allowance)} left in ${data.floating!.year}. Unused days don't carry over.`}</p>;
}
