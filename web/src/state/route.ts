// Settings is a page at #settings (#250), so it can be linked to and Back leaves it. #settings/<section> scrolls to
// one section (int, people, …).
import { useSyncExternalStore } from 'react';
import { setView, store } from './store';

const RE = /^#settings(?:\/(\w+))?$/;
const sub = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) };
const hash = () => location.hash;
// Whether our own openSettings added the history entry, so leaving can step Back to where the person was.
// leaving: that step Back is under way (it lands a moment later), so a second close must not step again.
let pushed = false, leaving = false;
addEventListener('hashchange', () => { leaving = false; if (!RE.test(location.hash)) pushed = false });

// Anything that shows the plan or the Calendar again (a plan or release picked, an item found, the Calendar) leaves
// Settings. A plan loading for the first time does not: #settings may be the address the page opened at.
const shown = () => { const s = store.get(), v = s.v; return [s.cur?.id, v.calendar, v.sel, v.selRel, v.calOpen, v.view, v.relPage] as const };
let last = shown();
store.subscribe(() => {
  const now = shown(), was = last; last = now;
  if (RE.test(location.hash) && now.some((x, i) => x !== was[i] && !(i === 0 && was[0] === undefined) && (i === 0 || x))) closeSettings();
});

const replace = (h: string) => { history.replaceState(history.state, '', h || location.pathname + location.search); dispatchEvent(new HashChangeEvent('hashchange')) };

/** null while Settings is not shown; else the section asked for ('' for none). */
export function useSettingsRoute(): string | null {
  const m = RE.exec(useSyncExternalStore(sub, hash));
  return m ? m[1] ?? '' : null;
}

export function openSettings(sec = '') {
  const h = '#settings' + (sec ? '/' + sec : '');
  setView({ railOpen: false, sel: null, selRel: null, qe: null, msel: [], histOpen: false, calOpen: false });
  if (RE.test(location.hash)) { replace(h); return }
  pushed = true; location.hash = h;
}

export function closeSettings() {
  if (!RE.test(location.hash) || leaving) return;
  if (pushed) { pushed = false; leaving = true; history.back() } else replace('');
}
