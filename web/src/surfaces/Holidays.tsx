// The Calendar's Holidays dialog (#104): a year's federal holidays on their observed dates and the extra days off,
// for everyone to read. Admins turn a holiday off for that year, turn it back on, add a day off with a name, or
// remove one; the server checks it and logs it (#135), and the change shows for everyone.
import { useEffect, useState } from 'react';
import { addDayOff, dropOverride, holidayYears, turnOff, wantYear, type YearHolidays } from '../state/holidays';
import { toast } from '../state/store';
import { IconButton } from '../ui/controls';
import { DateField } from '../ui/DateField';
import { DialogShell } from '../ui/Dialog';
import { Checkbox } from '../ui/fields';
import { Ico } from '../ui/Icon';
import { dayRange } from './Ooo';

const WD = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
const when = (d: string) => `${WD.format(new Date(d + 'T00:00:00Z'))}, ${dayRange(d, d)}`;
/** Run a change; its error, if any, goes to a toast. */
const run = (p: Promise<void>) => { p.catch((e: Error) => toast(e.message)) };

export function HolidaysDialog({ year: start, onClose }: { year: number; onClose: () => void }) {
  const [year, setYear] = useState(start), data = holidayYears.use().get(year);
  useEffect(() => { wantYear(year) }, [year]);
  // Focus Close rather than the first control (Previous year), whose tooltip would open with the dialog.
  return <DialogShell open onClose={onClose} className="hol-dlg" id="hol-dlg" labelledBy="hol-h"
    onOpenAutoFocus={e => { e.preventDefault(); document.getElementById('hol-close')?.focus() }}>
    <div className="hol-hd">
      <h2 id="hol-h">Holidays</h2>
      <IconButton icon="chev-left" className="quiet sm" id="hol-prev" label="Previous year" onClick={() => setYear(year - 1)} />
      <span className="hol-y" id="hol-y" aria-live="polite">{year}</span>
      <IconButton icon="chev-right" className="quiet sm" id="hol-next" label="Next year" onClick={() => setYear(year + 1)} />
    </div>
    <p>The US federal holidays on their observed dates (a Saturday holiday is observed the Friday before, a Sunday one the Monday after), and any extra days off. They show on everyone's calendar and don't count as working days.</p>
    {data ? <Year data={data} /> : <p className="hint">Loading…</p>}
    <div className="btns"><span className="grow"></span><button className="btn" id="hol-close" onClick={onClose}>Close</button></div>
  </DialogShell>;
}

function Year({ data }: { data: YearHolidays }) {
  const edit = data.can_edit, added = data.overrides.filter(o => o.kind === 'add');
  return <>
    <h3 className="pt-h">Federal holidays</h3>
    <ul className="pt-list" id="hol-fed">{data.federal.map(h => {
      const off = data.overrides.find(o => o.id === h.off);
      return <li key={h.date} className={'pt-row hol-row' + (off ? ' off' : '')} data-date={h.date}>
        <span className="pt-who"><span className="pt-name">{h.name}</span><span className="pt-meta">{when(h.date)}{off ? ' · off this year' : ''}</span></span>
        {edit ? <Checkbox role="switch" aria-label={`${h.name} is a day off`} checked={!off} onChange={on => run(on ? dropOverride(off!) : turnOff(h.date))} />
          : off ? <span className="pt-meta">Off</span> : null}
      </li>;
    })}</ul>
    <h3 className="pt-h">Extra days off</h3>
    {added.length ? <ul className="pt-list" id="hol-add">{added.map(o => <li key={o.id} className="pt-row hol-row" data-date={o.date}>
      <span className="pt-who"><span className="pt-name">{o.name}</span><span className="pt-meta">{when(o.date)}</span></span>
      {edit ? <IconButton icon="trash" className="sm" label={`Remove ${o.name}`} onClick={() => run(dropOverride(o))} /> : null}
    </li>)}</ul> : <p className="hint" id="hol-none">None this year.</p>}
    {edit ? <AddDay year={data.year} /> : <p className="hint">Only an admin can change holidays.</p>}
  </>;
}

function AddDay({ year }: { year: number }) {
  const [date, setDate] = useState(''), [name, setName] = useState(''), [err, setErr] = useState('');
  const add = () => {
    if (!date || !name.trim()) { setErr('Pick a day and give it a name.'); return }
    setErr('');
    addDayOff(date, name.trim()).then(() => { setDate(''); setName('') }).catch((e: Error) => setErr(e.message));
  };
  return <form className="hol-new" onSubmit={e => { e.preventDefault(); add() }}>
    <DateField id="hol-date" aria-label="Day off" value={date} min={`${year}-01-01`} max={`${year}-12-31`} onChange={setDate} />
    <input id="hol-name" aria-label="Name of the day off" placeholder="Office closure" maxLength={80} value={name} onChange={e => setName(e.target.value)} />
    <button type="submit" className="btn" id="hol-add-btn"><Ico n="plus" />Add day off</button>
    {err ? <p className="ferr" id="hol-err" role="alert">{err}</p> : null}
  </form>;
}
