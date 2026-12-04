// App Settings (decisions 34, 40): the viewer's own preferences, kept in this browser, plus where plans are stored and the
// server's modules and integrations. A Radix Dialog with Radix Tabs, rendered on the classic markup (#apd.ov > .dlg.aps, one
// section[data-apsec] per tab). The last section shown opens again (planner.apsec). Plan settings are per plan, in More.
import * as Tabs from '@radix-ui/react-tabs';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { sample } from '../model/core';
import { today } from '../../../shared/dates';
import { db, download } from '../state/api';
import { useStore } from '../state/hooks';
import { K, LS } from '../state/prefs';
import { resetSizes as resetAllSizes } from '../state/sizes';
import { newPlan, setLines, setTags, setTheme, toast } from '../state/store';
import { CheckRow, IconButton, Segmented } from '../ui/controls';
import { DialogShell } from '../ui/Dialog';
import { Ico } from '../ui/Icon';
import { Integrations, useIntegrations } from './Integrations';
import { Modules } from './Modules';
import { PeopleTeams } from './People';
import { clickOpensQuick } from './QuickEdit';
import { Conn, NameInput, ThemeSeg } from './shared';

interface Sec { k: string; label: string; icon: string; body: ReactNode }

function General() {
  const theme = useStore(s => s.theme);
  return <>
    <div className="aprow"><label htmlFor="ap-me">Your name</label><NameInput id="ap-me" placeholder="Shown next to your changes in History" /></div>
    <div className="aprow"><span id="ap-thm-l">Theme</span><ThemeSeg labelledBy="ap-thm-l" theme={theme} onPick={setTheme} /></div>
  </>;
}
function MapPrefs() {
  const lines = useStore(s => s.v.linesOn), tags = useStore(s => s.v.tagsOn), [edmore, setEdmore] = useState(LS.get(K.edmore) === '1');
  const [click, setClick] = useState<'quick' | 'panel'>(() => clickOpensQuick() ? 'quick' : 'panel');
  const resetSizes = () => { resetAllSizes(); toast('Sizes and zoom are back to their defaults.') };
  return <>
    <div className="aprow"><span>Dependency lines</span><CheckRow cls="ckf" id="ap-lines" checked={lines} onChange={setLines} inner={<span>Draw every dependency line on the map<kbd className="vkb">L</kbd></span>} /></div>
    <div className="aprow"><span>Link tags</span><CheckRow cls="ckf" id="ap-tags" checked={tags} onChange={setTags} inner={<span>Label every line with its type and lag<kbd className="vkb">T</kbd></span>} /></div>
    <div className="aprow"><span>Editor</span><CheckRow cls="ckf" id="ap-edmore" checked={edmore} onChange={on => { setEdmore(on); LS.set(K.edmore, on ? '1' : '0') }} inner={<span>Start with <i>More options</i> open</span>} /></div>
    <div className="aprow"><span id="ap-click-l">Clicking an item opens</span><div><Segmented aria-labelledby="ap-click-l" id="ap-click" attr="data-click" value={click} onPick={c => { setClick(c); LS.set(K.clickOpens, c) }}
      choices={[{ v: 'quick', label: 'Quick edit' }, { v: 'panel', label: 'Full panel' }]} /><p className="hint">Applies to tasks, milestones and external items. Cmd+click or Ctrl+click always opens the side panel.</p></div></div>
    <div className="apacts"><button className="btn" id="ap-lay" aria-describedby="ap-lay-h" onClick={resetSizes}>Reset sizes and zoom</button><p className="hint" id="ap-lay-h">Puts the panel, column, step and timeline sizes and the map zoom back to their defaults.</p></div>
  </>;
}
function PlansPrefs({ close }: { close: () => void }) {
  const server = useStore(s => s.server);
  const backup = async () => { try { download('relyk-chains-backup-' + today() + '.json', JSON.stringify(await db.exportAll())) } catch (e) { toast((e as Error).message) } };
  return <>
    <div className="aprow"><span>Where plans are saved</span><div><Conn id="ap-conn" /><p className="hint" id="ap-store">{server.up ? `On the server at ${location.host}${server.ver ? ' (version ' + server.ver + ')' : ''}, in planner.db. Every version and the change log are saved there too.` : 'The server cannot be reached, so nothing can be saved.'}</p></div></div>
    <div className="apacts"><button className="btn" id="ap-backup" onClick={backup}><Ico n="download" />Back up every plan</button><button className="btn" id="ap-sample" onClick={async () => { close(); await newPlan(sample(), 'Sample plan') }}><Ico n="plus" />New sample plan</button><p className="hint">To restore a backup, use <b>Import</b>. Behind a sign-in, an admin's backup also holds the people, teams and Calendar data. The sample plan shows every feature.</p></div>
  </>;
}

/** open/onClose come from App; closing asks the Integrations cards first (unsaved edits hold the dialog once). */
export function Settings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState(() => LS.get(K.apsec) || 'gen'), list = useRef<HTMLDivElement>(null);
  const pick = (k: string) => { setTab(k); LS.set(K.apsec, k) };
  const int = useIntegrations(open, () => pick('int'));
  // A New team name typed but not added holds the dialog once, as unsaved card edits do; closing again drops it.
  const draft = useRef(''), [teamWarn, setTeamWarn] = useState(false), [onDraft] = useState(() => (n: string) => { draft.current = n });
  const close = () => {
    if (!int.canClose()) return;
    if (draft.current && !teamWarn) { setTeamWarn(true); pick('people'); setTimeout(() => document.getElementById('pt-new')?.focus()); return }
    setTeamWarn(false); onClose();
  }, signin = useStore(s => s.signin) !== null;
  const secs: Sec[] = [
    { k: 'gen', label: 'General', icon: 'user', body: <General /> },
    { k: 'map', label: 'Map', icon: 'map', body: <MapPrefs /> },
    { k: 'plans', label: 'Plans and storage', icon: 'server', body: <PlansPrefs close={onClose} /> },
    // Modules first (#181), then the integration cards as before. The key stays 'int' so a saved last section still opens.
    { k: 'int', label: 'Modules & Integrations', icon: 'link', body: <><h3>Modules & Integrations</h3>
      <h4 className="pt-h">Modules</h4><Modules /><h4 className="pt-h">Integrations</h4><Integrations api={int} /></> },
    // Only behind a sign-in (#102): without one the app has no people or teams.
    ...(signin ? [{ k: 'people', label: 'People & teams', icon: 'users', body: <PeopleTeams onDraft={onDraft} warn={teamWarn} /> }] : []),
  ];
  const cur = secs.some(s => s.k === tab) ? tab : 'gen';
  // Radix's vertical tabs answer Up and Down; the phone layout lays them out in a row, so Left and Right move too.
  const key = (e: KeyboardEvent) => {
    const d = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key]; if (!d) return;
    const i = secs.findIndex(s => s.k === cur), n = secs[(i + d + secs.length) % secs.length]!; e.preventDefault(); pick(n.k);
    list.current?.querySelector<HTMLElement>(`[data-aps="${n.k}"]`)?.focus();
  };
  return <DialogShell open={open} onClose={close} ovId="apd" className="aps" labelledBy="aph" describedBy="aps-say" dismiss="backdrop"
    onOpenAutoFocus={e => { e.preventDefault(); document.getElementById(cur === 'gen' ? 'ap-me' : 'ap-tab-' + cur)?.focus() }}>
          <div className="aps-hd"><h2 id="aph">Settings</h2><p className="aps-say" id="aps-say">These settings are saved in this browser only. For settings that apply to the whole plan, use <b>More &gt; Plan settings</b>.</p><IconButton icon="x" id="ap-x" label="Close settings" tip="Close" onClick={close} /></div>
          <Tabs.Root className="aps-bd" value={cur} onValueChange={pick} orientation="vertical" activationMode="automatic">
            <Tabs.List className="aps-nav" aria-label="Settings sections" ref={list} onKeyDown={key} loop>
              {/* Radix focuses a tab from script on mousedown, which Chrome rings (focus-visible) because the dialog opened by
                 focusing Your name from script. Skipping that call lets the mousedown focus the tab natively, unringed;
                 Radix still selects it. */}
              {secs.map(s => <Tabs.Trigger key={s.k} value={s.k} id={'ap-tab-' + s.k} data-aps={s.k} aria-controls={'ap-' + s.k} onMouseDown={e => { const t = e.currentTarget; t.focus = () => {}; queueMicrotask(() => { delete (t as Partial<HTMLElement>).focus }) }}><Ico n={s.icon} />{s.label}</Tabs.Trigger>)}
            </Tabs.List>
            {/* Every panel stays mounted (hidden when not chosen) so typed values and card edits survive switching. */}
            {secs.map(s => <Tabs.Content key={s.k} value={s.k} forceMount asChild>
              <section id={'ap-' + s.k} data-apsec={s.k} data-aplabel={s.label} data-apicon={s.icon} className="aps-pn" aria-labelledby={'ap-tab-' + s.k} hidden={s.k !== cur}>{s.body}</section>
            </Tabs.Content>)}
          </Tabs.Root>
          <div className="btns aps-ft"><button className="btn pri" id="ap-done" onClick={close}>Done</button></div>
  </DialogShell>;
}
