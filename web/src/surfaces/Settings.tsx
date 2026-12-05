// App Settings (decisions 34, 40; #250): a page at #settings in place of the plan, one centered column of sections split
// by rules. Each section says whose settings it holds: yours in this browser, the open plan's, or the server's (modules,
// integrations, people). Back, Escape or the sidebar's plans leave it; unsaved integration edits or a team name typed
// but not added hold it once.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { sample } from '../model/core';
import { today } from '../../../shared/dates';
import { db, download } from '../state/api';
import { useStore } from '../state/hooks';
import { K, LS } from '../state/prefs';
import { closeSettings, openSettings } from '../state/route';
import { resetSizes as resetAllSizes } from '../state/sizes';
import { newPlan, setLines, setTags, setTheme, setView, toast } from '../state/store';
import { CheckRow, IconButton, Segmented, SetRow } from '../ui/controls';
import { Ico } from '../ui/Icon';
import { AppBarStart } from './Main';
import { Integrations, useIntegrations } from './Integrations';
import { Modules } from './Modules';
import { PeopleTeams } from './People';
import { clickOpensQuick } from './QuickEdit';
import { Conn, NameInput, ThemeSeg } from './shared';

function Section({ k, title, scope, children }: { k: string; title: string; scope: string; children: ReactNode }) {
  return <section id={'ap-' + k} data-apsec={k} className="apsec" aria-labelledby={'ap-h-' + k}>
    <div className="apsec-hd"><h3 id={'ap-h-' + k} tabIndex={-1}>{title}</h3><span className="apsec-sc">{scope}</span></div>
    {children}
  </section>;
}

function General() {
  const theme = useStore(s => s.theme);
  return <>
    <SetRow label="Your name" htmlFor="ap-me"><NameInput id="ap-me" placeholder="Shown in History" /></SetRow>
    <SetRow label="Theme" labelId="ap-thm-l"><ThemeSeg labelledBy="ap-thm-l" theme={theme} onPick={setTheme} /></SetRow>
  </>;
}
function MapPrefs() {
  const lines = useStore(s => s.v.linesOn), tags = useStore(s => s.v.tagsOn), [edmore, setEdmore] = useState(LS.get(K.edmore) === '1');
  const [click, setClick] = useState<'quick' | 'panel'>(() => clickOpensQuick() ? 'quick' : 'panel');
  const resetSizes = () => { resetAllSizes(); toast('Sizes and zoom are back to their defaults.') };
  return <>
    <SetRow label="Dependency lines"><CheckRow cls="ckf" id="ap-lines" checked={lines} onChange={setLines} inner={<span>Show all<kbd className="vkb">L</kbd></span>} /></SetRow>
    <SetRow label="Link tags"><CheckRow cls="ckf" id="ap-tags" checked={tags} onChange={setTags} inner={<span>Show type and lag<kbd className="vkb">T</kbd></span>} /></SetRow>
    <SetRow label="Editor"><CheckRow cls="ckf" id="ap-edmore" checked={edmore} onChange={on => { setEdmore(on); LS.set(K.edmore, on ? '1' : '0') }} inner={<span>Open <i>More options</i></span>} /></SetRow>
    <SetRow label="Clicking an item" labelId="ap-click-l" help="Applies to tasks, milestones and external items. Cmd+click or Ctrl+click always opens the side panel.">
      <Segmented aria-labelledby="ap-click-l" id="ap-click" attr="data-click" value={click} onPick={c => { setClick(c); LS.set(K.clickOpens, c) }}
        choices={[{ v: 'quick', label: 'Quick edit' }, { v: 'panel', label: 'Full panel' }]} /></SetRow>
    <SetRow label="Sizes and zoom" help="Puts the panel, column, step and timeline sizes and the map zoom back to their defaults.">
      <button className="btn sm" id="ap-lay" onClick={resetSizes}>Reset</button></SetRow>
  </>;
}
function ThisPlan() {
  const open = () => { closeSettings(); setView({ calendar: false, calOpen: true, sel: null, selRel: null, histOpen: false }) };
  return <SetRow label="Plan settings" help="Status date, item IDs, ticket links, team and map layout. They apply to everyone who uses this plan.">
    <button className="btn sm" id="ap-plan" onClick={open}><Ico n="settings" />Open</button></SetRow>;
}
function PlansPrefs() {
  const server = useStore(s => s.server);
  const backup = async () => { try { download('relyk-chains-backup-' + today() + '.json', JSON.stringify(await db.exportAll())) } catch (e) { toast((e as Error).message) } };
  return <>
    <SetRow label="Saved on" help={<span id="ap-store">{server.up ? `The server at ${location.host}${server.ver ? ' (version ' + server.ver + ')' : ''}, in planner.db. Every version and the change log are saved there too.` : 'The server cannot be reached, so nothing can be saved.'}</span>}><Conn id="ap-conn" /></SetRow>
    <SetRow label="Backup" help={<>To restore one, use <b>Import</b>. Behind a sign-in, an admin's backup also holds the people, teams and Calendar data.</>}>
      <button className="btn sm" id="ap-backup" onClick={backup}><Ico n="download" />Back up every plan</button></SetRow>
    <SetRow label="Sample plan" help="A plan that shows every feature, to try things out.">
      <button className="btn sm" id="ap-sample" onClick={async () => { closeSettings(); await newPlan(sample(), 'Sample plan') }}><Ico n="plus" />New sample plan</button></SetRow>
  </>;
}

/** sec: the section the address asked for, scrolled into view; '' for the top. */
export function Settings({ sec }: { sec: string }) {
  const int = useIntegrations(() => openSettings('int'));
  const signin = useStore(s => s.signin) !== null, hasPlan = useStore(s => s.cur) !== null;
  // A New team name typed but not added holds the page once, as unsaved card edits do; leaving again drops it.
  const draft = useRef(''), [teamWarn, setTeamWarn] = useState(false), [onDraft] = useState(() => (n: string) => { draft.current = n });
  const close = () => {
    if (!int.canClose()) return;
    if (draft.current && !teamWarn) { setTeamWarn(true); openSettings('people'); setTimeout(() => document.getElementById('pt-new')?.focus()); return }
    setTeamWarn(false); closeSettings();
  };
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close });
  // Escape leaves, unless something on the page (a menu, a list, a dialog) took it first.
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.ov,[role=dialog],[role=menu],[role=listbox]')) closeRef.current() };
    document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    const h = document.getElementById(sec ? 'ap-h-' + sec : 'aph');
    h?.focus({ preventScroll: true }); if (sec) h?.closest('section')?.scrollIntoView({ block: 'start' }); else scrollTo(0, 0);
  }, [sec]);
  // Leaving hands focus back to the sidebar's Settings button, where it came from.
  useEffect(() => () => { if (document.getElementById('apd')?.contains(document.activeElement)) document.getElementById('app-set')?.focus({ preventScroll: true }) }, []);
  return <main className="main setp" id="apd" aria-labelledby="aph">
    <header className="appbar">
      <AppBarStart />
      <IconButton icon="chev-left" id="ap-x" label="Back" tip="Back (Esc)" onClick={close} />
      <h2 className="setp-ttl" id="aph" tabIndex={-1}>Settings</h2>
    </header>
    <div className="setp-col">
      <Section k="gen" title="General" scope="This browser"><General /></Section>
      <Section k="map" title="Map" scope="This browser"><MapPrefs /></Section>
      {hasPlan ? <Section k="cur" title="This plan" scope="Everyone on this plan"><ThisPlan /></Section> : null}
      <Section k="plans" title="Plans and storage" scope="This server"><PlansPrefs /></Section>
      {/* Modules, people and teams only behind a sign-in (#102, #181): without one the app has no people. */}
      {signin ? <Section k="mod" title="Modules" scope="This server"><Modules /></Section> : null}
      <Section k="int" title="Integrations" scope="This server"><Integrations api={int} /></Section>
      {signin ? <Section k="people" title="People & teams" scope="This server"><PeopleTeams onDraft={onDraft} warn={teamWarn} /></Section> : null}
    </div>
  </main>;
}
