// The OOO tab's Year view (#223, decision 89): the year's twelve months as small grids, Sunday first like the Month
// view. Each day is tinted by how many of the people shown are off: PTO and Holiday count as a person each, part-day OOO
// as half, and a day with only part-day OOO gets the lighter OOO tint. Holidays are underlined in amber and today is
// ringed. Hovering or focusing a day lists who is out; clicking it (or Enter) opens the Month view there. The people
// panel is the Month view's, with the same hide/show and type choices, and counts days off in the year.
import { dayNum, holidays, isoDay, weekday } from '../../../shared/dates';
import { daysOff } from '../../../shared/timeoff';
import { DOW, MON, MONTHS } from '../model/core';
import { holidayYears, overridesOf } from '../state/holidays';
import { showCal, showView, type CalData } from '../state/ooo';
import { focusDay, PeoplePanel, usePanel } from './OooMonth';
import { TYPE_NAME } from './oooTypes';

const SUN_FIRST = [6, 0, 1, 2, 3, 4, 5];

export function OooYear({ data, year, meId }: { data: CalData; year: number; meId: number }) {
  const panel = usePanel(meId), { hidden, show } = panel, ov = overridesOf(holidayYears.use());
  const hol = new Map(show.hol ? holidays(year, ov).map(h => [h.date, h.name]) : []);
  const byId = new Map(data.people.map(p => [p.id, p])), seen = data.people.filter(p => !hidden.includes(p.id)).length;
  // Who is out each day, with that day's type, for the people and types shown.
  const out = new Map<string, { name: string; type: keyof typeof TYPE_NAME }[]>();
  for (const o of data.ooo) {
    const p = byId.get(o.person_id);
    if (!p || hidden.includes(p.id)) continue;
    for (const d of o.days) if (show[d.type] && d.day.startsWith(String(year))) (out.get(d.day) ?? out.set(d.day, []).get(d.day)!).push({ name: p.name, type: d.type });
  }
  const y0 = `${year}-01-01`, y1 = `${year}-12-31`;
  const daysOut = (pid: number) => data.ooo.filter(o => o.person_id === pid).reduce((n, o) => n + daysOff(o.days).filter(d => d.day >= y0 && d.day <= y1).length, 0);
  const go = (d: string) => { focusDay.d = d; showCal({ month: d.slice(0, 7) }); showView('month') };

  return <div className="om oy">
    <div className="oy-cal" id="ooo-year" role="group" aria-label={`Out of office, ${year}`}>{MONTHS.map((_, m) => month(m))}</div>
    <PeoplePanel data={data} meId={meId} panel={panel} daysOut={daysOut} span="year" />
  </div>;

  function month(m: number) {
    const first = dayNum(`${year}-${String(m + 1).padStart(2, '0')}-01`)!, lead = (weekday(first) + 1) % 7;
    const len = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    return <section className="oy-m" key={m} aria-label={`${MONTHS[m]} ${year}`}>
      <h4 className="oy-mh">{MONTHS[m]}</h4>
      <div className="oy-g">
        {SUN_FIRST.map(i => <span key={i} className="oy-dow" aria-hidden="true">{DOW[i]!.slice(0, 1)}</span>)}
        {Array.from({ length: len }, (_, i) => day(first + i, i === 0 ? lead + 1 : undefined))}
      </div>
    </section>;
  }

  function day(n: number, col?: number) {
    const d = isoDay(n), name = hol.get(d), who = out.get(d) ?? [];
    const full = who.filter(w => w.type !== 'ooo').length, part = who.length - full, score = seen ? (full + part / 2) / seen : 0;
    // Four steps of the tint; any day with someone off fully gets at least the first.
    const lvl = full ? Math.min(4, Math.max(1, Math.ceil(score * 4))) : 0;
    const cls = ['oy-d', weekday(n) > 4 && 'wk', name && 'hol', d === data.today && 'tdy', lvl ? 'l' + lvl : part ? 'part' : ''].filter(Boolean).join(' ');
    const date = `${DOW[weekday(n)]}, ${MON[+d.slice(5, 7) - 1]} ${+d.slice(8)}`;
    const list = who.map(w => `${w.name} (${w.type === 'ooo' ? 'OOO, part day' : TYPE_NAME[w.type]})`).join(', ');
    const tip = [name, who.length ? `Out: ${list}` : ''].filter(Boolean).join('. ');
    return <button key={d} className={cls} data-date={d} data-out={who.length || undefined} style={col ? { gridColumnStart: col } : undefined} data-tip={tip || undefined}
      aria-label={`${date}${d === data.today ? ', today' : ''}${name ? ', ' + name : ''}${who.length ? `, out: ${list}` : ', nobody out'}. Open the month`}
      onClick={() => go(d)}>{+d.slice(8)}</button>;
  }
}
