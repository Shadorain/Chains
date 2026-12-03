// A date field drawn by the design system (docs/DESIGN.md, Date field): a text input that takes a typed date in the
// formats Import reads, a calendar popover on Radix Popover following the WAI-ARIA date picker dialog pattern, and a
// clear button. Weeks start on Monday, as the Gantt's week columns do. Values are YYYY-MM-DD or '' (no date).
import * as PO from '@radix-ui/react-popover';
import { useEffect, useLayoutEffect, useRef, useState, type FocusEventHandler, type KeyboardEvent, type KeyboardEventHandler, type Ref } from 'react';
import { dn, iso, todayIso } from '../model/core';
import { pdate } from '../model/import';
import { Ico } from './Icon';
import { inFlow } from './menus';

type Data = Partial<Record<`data-${string}`, string>>;
const DOW = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = (n: number) => new Date(n * 864e5);
/** Monday 0 … Sunday 6. */
const wd = (n: number) => (day(n).getUTCDay() + 6) % 7;
const monthStart = (n: number) => { const d = day(n); return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 864e5) };
/** The same day of the month `k` months on, kept inside the shorter month. */
function addMonths(n: number, k: number) {
  const d = day(n), y = d.getUTCFullYear(), m = d.getUTCMonth() + k, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Math.round(Date.UTC(y, m, Math.min(d.getUTCDate(), last)) / 864e5);
}
const longDate = (n: number) => { const d = day(n); return `${DOW[wd(n)]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}` };
// A whole date as typed: ISO, M/D/YYYY (D/M/YYYY when the first part can't be a month), or with a month name and a
// four-digit year (3 Dec 2026, Dec 3 2026). While typing only these count, so "1/2/20" isn't taken as 2020 mid-year.
const WHOLE = /^\d{4}-\d{2}-\d{2}$|^\d{1,2}\/\d{1,2}\/\d{4}$|^(?=.*[A-Za-z]{3}).*\d{4}$/;
/** What typed text means: a date, '' when blank, or null when it isn't a date (yet) or falls outside min..max. */
function readDate(s: string, typing: boolean, min?: string, max?: string): string | null {
  const t = s.trim(); if (!t) return '';
  // Import also reads spreadsheet serial numbers; typed digits alone are not a date.
  if (/^\d+(\.\d+)?$/.test(t) || (typing && !WHOLE.test(t))) return null;
  const v = pdate(t), y = +v.slice(0, 4);
  return v && y >= 1900 && y <= 2200 && (!min || v >= min) && (!max || v <= max) ? v : null;
}

/**
 * onChange runs while typing whenever the text is a whole date (for soft() edits) and on a pick or clear; onCommit when
 * the field commits (blur or Enter, the native change event), a day is picked or the date cleared. A text that isn't a
 * date when the field commits goes back to the last value. onFocus also runs as the calendar opens, so a picked date
 * has its undo snapshot.
 */
export function DateField({ value, onChange, onCommit, onFocus, min, max, clearable = true, ref, id, disabled, ...rest }: {
  value: string; onChange?: (v: string) => void; onCommit?: (v: string) => void; onFocus?: () => void; min?: string; max?: string;
  clearable?: boolean; ref?: Ref<HTMLInputElement>; id?: string; disabled?: boolean; placeholder?: string; 'aria-label'?: string;
  'aria-describedby'?: string; onKeyDown?: KeyboardEventHandler<HTMLInputElement>; onBlur?: FocusEventHandler<HTMLInputElement>;
} & Data) {
  const inp = useRef<HTMLInputElement>(null), cb = useRef({ value, onChange, onCommit, min, max });
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => { cb.current = { value, onChange, onCommit, min, max } });
  // Show the value when it changed elsewhere (Undo, Use today), but not over a typed text that already means it.
  useEffect(() => { const el = inp.current!; if (readDate(el.value, false) !== value) el.value = value }, [value]);
  useEffect(() => {
    const el = inp.current!;
    el.onchange = () => {
      const c = cb.current, v = readDate(el.value, false, c.min, c.max);
      if (v === null) { el.value = c.value; return }
      el.value = v; if (v !== c.value) c.onChange?.(v); c.onCommit?.(v);
    };
    return () => { el.onchange = null };
  }, []);
  const put = (v: string) => { const el = inp.current!; el.value = v; if (v !== value) onChange?.(v); onCommit?.(v) };
  const setRef = (el: HTMLInputElement | null) => { inp.current = el; if (typeof ref === 'function') ref(el); else if (ref) ref.current = el };
  return <PO.Root open={open} onOpenChange={o => { if (o) onFocus?.(); setOpen(o) }}>
    <PO.Anchor asChild><span className="datef">
      <input {...rest} ref={setRef} id={id} type="text" defaultValue={value} disabled={disabled} autoComplete="off" spellCheck={false}
        placeholder={rest.placeholder ?? 'YYYY-MM-DD'} onFocus={onFocus}
        onChange={e => { const v = readDate(e.currentTarget.value, true, min, max); if (v !== null && v !== value) onChange?.(v) }} />
      {clearable && value && !disabled ? <button type="button" className="datef-b" aria-label="Clear date" onClick={() => { onFocus?.(); put(''); inp.current!.focus() }}><Ico n="x" /></button> : null}
      <PO.Trigger asChild><button type="button" className="datef-b" aria-label={'Choose date' + (value ? ', ' + longDate(dn(value)!) : '')} disabled={disabled}><Ico n="calendar" /></button></PO.Trigger>
    </span></PO.Anchor>
    <PO.Portal>
      <PO.Content className="menu dcal" role="dialog" aria-label="Choose date" side="bottom" align="end" sideOffset={4} collisionPadding={8} style={inFlow('popover')}
        onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => { e.preventDefault(); inp.current?.focus() }}>
        <Calendar value={value} min={min} max={max} onPick={v => { put(v); setOpen(false) }} />
      </PO.Content>
    </PO.Portal>
  </PO.Root>;
}

/** The month grid: one focusable day (roving tabindex), moved by arrows, PageUp/PageDown (Shift for a year), Home/End. */
function Calendar({ value, min, max, onPick }: { value: string; min?: string; max?: string; onPick: (v: string) => void }) {
  const today = dn(todayIso())!, lo = min ? dn(min) : null, hi = max ? dn(max) : null;
  const clamp = (n: number) => Math.min(hi ?? Infinity, Math.max(lo ?? -Infinity, n));
  const [focus, setFocus] = useState(() => clamp(dn(value) ?? today));
  const grid = useRef<HTMLTableElement>(null), ms = monthStart(focus), first = ms - wd(ms), m = day(ms).getUTCMonth();
  useLayoutEffect(() => { grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus() }, [focus]);
  const off = (n: number) => (lo !== null && n < lo) || (hi !== null && n > hi);
  const key = (e: KeyboardEvent) => {
    const k = e.key, mv: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -wd(focus), End: 6 - wd(focus) };
    let n: number | null = k in mv ? focus + mv[k]! : k === 'PageUp' || k === 'PageDown' ? addMonths(focus, (k === 'PageUp' ? -1 : 1) * (e.shiftKey ? 12 : 1)) : null;
    if (n === null) { if ((k === 'Enter' || k === ' ') && !off(focus)) { e.preventDefault(); onPick(iso(focus)) } return }
    e.preventDefault(); n = clamp(n); setFocus(n);
  };
  const weeks = [0, 1, 2, 3, 4, 5].map(w => [0, 1, 2, 3, 4, 5, 6].map(d => first + w * 7 + d));
  const label = `${MONTHS[m]} ${day(ms).getUTCFullYear()}`;
  return <>
    <div className="dcal-hd">
      <button type="button" className="btn icon quiet sm" aria-label="Previous month" onClick={() => setFocus(clamp(addMonths(focus, -1)))}><Ico n="chev-left" /></button>
      <h3 id="dcal-l" aria-live="polite">{label}</h3>
      <button type="button" className="btn icon quiet sm" aria-label="Next month" onClick={() => setFocus(clamp(addMonths(focus, 1)))}><Ico n="chev-right" /></button>
    </div>
    <table ref={grid} role="grid" aria-labelledby="dcal-l" onKeyDown={key}>
      <thead><tr>{DOW.map(d => <th key={d} scope="col" abbr={d}>{d.slice(0, 2)}</th>)}</tr></thead>
      <tbody>{weeks.map(wk => <tr key={wk[0]}>{wk.map(n => {
        const v = iso(n), cls = [day(n).getUTCMonth() !== m && 'out', n === today && 'tdy'].filter(Boolean).join(' ');
        return <td key={n} data-date={v} className={cls || undefined} tabIndex={n === focus ? 0 : -1} aria-selected={v === value} aria-current={n === today ? 'date' : undefined}
          aria-disabled={off(n) || undefined} aria-label={longDate(n)} onClick={() => { if (!off(n)) onPick(v) }}>{day(n).getUTCDate()}</td>;
      })}</tr>)}</tbody>
    </table>
    <div className="dcal-ft"><button type="button" className="btn sm" disabled={off(today)} onClick={() => onPick(iso(today))}>Today</button></div>
  </>;
}
