// Small pieces used by more than one surface.
import type { Ref } from 'react';
import { useStore } from '../state/hooks';
import type { Theme } from '../state/prefs';
import { saveMe, typeMe } from '../state/store';
import { Ico } from '../ui/Icon';

/** Where plans are kept: one line in the account menu and in Settings (every .conn). store.js connSet(). */
export function Conn({ id }: { id: string }) {
  const up = useStore(s => s.server.up);
  return <div id={id} className={'conn' + (up ? '' : ' off')} title={up ? 'Plans, versions and the change log are kept in planner.db' : 'The server cannot be reached'}>
    <Ico n={up ? 'server' : 'alert'} />{up ? 'Saved on the local server' : 'Cannot reach the server'}
  </div>;
}

const THEMES: [Theme, string, string][] = [['system', 'monitor', 'System'], ['light', 'sun', 'Light'], ['dark', 'moon', 'Dark']];
export function ThemeSeg({ labelledBy, theme, onPick }: { labelledBy: string; theme: Theme; onPick: (t: Theme) => void }) {
  return <div className="seg thm" role="group" aria-labelledby={labelledBy}>
    {THEMES.map(([v, icon, l]) => <button key={v} data-thm={v} aria-pressed={theme === v} onClick={() => onPick(v)}><Ico n={icon} />{l}</button>)}
  </div>;
}

/** Your name: typed into either field (account menu, Settings) both show it; saved when the field commits (change). */
export function NameInput({ id, placeholder }: { id: string; placeholder: string }) {
  const me = useStore(s => s.me);
  // React's onChange is the input event; the classic page saved on the native change event (on blur after an edit).
  const ref: Ref<HTMLInputElement> = el => { if (el) el.onchange = saveMe };
  return <input id={id} ref={ref} placeholder={placeholder} autoComplete="name" value={me} onChange={e => typeMe(e.target.value)} />;
}
