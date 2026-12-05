// Settings > People & teams (#102), shown only behind a sign-in. Everyone sees the lists; the controls each person
// may use follow the server's `can` answers (admins: everything; PMs: their own team; members: their own name).
// Admins and PMs also see recent changes (#135): all teams for an admin, their own for a PM.
import { useEffect, useState } from 'react';
import { ago, toast } from '../state/store';
import { addTeam, deleteTeam, editPerson, people, renameTeam, ROLE_LABEL, teamHistory, teamSeq, type Change, type People as P, type Person, type Role, type Team } from '../state/team';
import { IconButton } from '../ui/controls';
import { Select } from '../ui/fields';
import { CommitInput } from './edparts';

/** Run a change; its error, if any, goes to a toast. */
const run = (p: Promise<void>) => { p.catch((e: Error) => toast(e.message)) };
const teamSize = (t: Team) => `${t.name} · ${t.size} ${t.size === 1 ? 'person' : 'people'}`;

function TeamRow({ t }: { t: Team }) {
  const canRename = t.can.includes('rename');
  return <li className="pt-row" data-team={t.id}>
    {canRename ? <CommitInput className="pt-name" aria-label={`Team name, ${t.name}`} value={t.name} onCommit={v => { if (v.trim() && v.trim() !== t.name) run(renameTeam(t, v)) }} /> : <span className="pt-name">{t.name}</span>}
    <span className="pt-meta">{`${t.size} ${t.size === 1 ? 'person' : 'people'}`}</span>
    {t.can.includes('delete') ? <IconButton icon="trash" className="sm" label={`Delete team ${t.name}`} tip="Delete this team. Its people and plans are left with no team." onClick={() => run(deleteTeam(t))} /> : null}
  </li>;
}

function NewTeam({ onDraft, warn }: { onDraft: (name: string) => void; warn: boolean }) {
  const [name, setName] = useState('');
  const add = () => { const n = name.trim(); if (n) run(addTeam(n).then(() => setName(''))) };
  useEffect(() => { onDraft(name.trim()) }, [name, onDraft]);
  useEffect(() => () => onDraft(''), [onDraft]);
  return <><div className="pt-add"><input id="pt-new" className="pt-name" placeholder="New team name" aria-label="New team name" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }} /><button className="btn" id="pt-new-add" disabled={!name.trim()} onClick={add}>Add team</button></div>
    {warn && name.trim() ? <p className="ferr" id="pt-new-say" role="alert">Not added. Add the team, or close again to drop it.</p> : null}</>;
}

function PersonRow({ p, data }: { p: Person; data: P }) {
  const may = (k: Person['can'][number]) => p.can.includes(k);
  // A PM can only put people in their own team; an admin in any.
  const teams = data.me.role === 'admin' ? data.teams : data.teams.filter(t => t.id === data.me.team_id || t.id === p.team_id);
  const teamName = data.teams.find(t => t.id === p.team_id)?.name ?? 'No team';
  const roles: Role[] = data.me.role === 'admin' ? ['admin', 'pm', 'member'] : ['pm', 'member'];
  return <li className="pt-row pt-person" data-person={p.id}>
    <span className="pt-who">
      {may('name') ? <CommitInput className="pt-name" aria-label={`Display name for ${p.login}`} value={p.name} placeholder={p.login} onCommit={v => { if (v.trim() !== p.name) run(editPerson(p, { name: v })) }} /> : <span className="pt-name">{p.name}</span>}
      <span className="pt-meta">{p.login}{p.id === data.me.id ? ' (you)' : ''}</span>
    </span>
    {may('team') ? <Select className="pt-sel" aria-label={`Team for ${p.name}`} value={String(p.team_id ?? '')} onChange={v => run(editPerson(p, { team_id: v ? +v : null }))}
      options={[{ v: '', l: 'No team' }, ...teams.map(t => ({ v: String(t.id), l: t.name }))]} /> : <span className="pt-sel pt-ro">{teamName}</span>}
    {may('role') ? <Select className="pt-sel" aria-label={`Role for ${p.name}`} value={p.role} onChange={v => run(editPerson(p, { role: v as Role }))}
      options={roles.map(r => ({ v: r, l: ROLE_LABEL[r] }))} /> : <span className="pt-sel pt-ro">{ROLE_LABEL[p.role]}</span>}
  </li>;
}

/** Recent changes: every team's for an admin, their own team's for a PM; nothing for anyone else. Reloads when the
 * lists change, here or on someone else's screen. */
function Recent({ data }: { data: P }) {
  const { me } = data, scope = me.role === 'admin' ? null : me.role === 'pm' && me.team_id !== null ? me.team_id : undefined;
  const seq = teamSeq.use(), [list, setList] = useState<Change[] | null>(null);
  useEffect(() => {
    if (scope === undefined) return;
    let live = true;
    teamHistory(scope).then(r => { if (live) setList(r) }).catch((e: Error) => toast('Couldn\'t load recent changes: ' + e.message));
    return () => { live = false };
  }, [scope, seq, data]);
  if (scope === undefined) return null;
  return <>
    <h4 className="pt-h">{scope === null ? 'Recent changes, all teams' : 'Recent changes in your team'}</h4>
    {!list ? <p className="hint">Loading…</p> : list.length ? <ul className="pt-list pt-log" id="pt-log">{list.map(c => <li key={c.seq} className="pt-row"><span className="pt-say">{c.summary}</span><span className="pt-meta">{ago(c.at)}</span></li>)}</ul> : <p className="hint">No changes yet.</p>}
  </>;
}

const YOU: Record<Role, string> = { admin: 'an admin', pm: 'the PM', member: 'a member' };
export const NO_TEAM = 'You are not on a team yet. Ask your PM to add you to a team.';

/** onDraft and warn: a typed but not yet added team name holds Settings once on closing (#211). */
export function PeopleTeams({ onDraft, warn }: { onDraft: (name: string) => void; warn: boolean }) {
  const data = people.use();
  if (!data) return <p className="muted">Loading people and teams…</p>;
  const { me, team } = data;
  return <>
    <h3>People &amp; teams</h3>
    <p className="hint" id="pt-you">{team ? `You are ${YOU[me.role]} in ${teamSize(team)}.` : me.role === 'admin' ? 'You are an admin and not on a team.' : NO_TEAM}</p>
    <h4 className="pt-h">Teams</h4>
    {data.teams.length ? <ul className="pt-list" id="pt-teams">{data.teams.map(t => <TeamRow key={t.id} t={t} />)}</ul> : <p className="hint">No teams yet.</p>}
    {data.canCreateTeam ? <NewTeam onDraft={onDraft} warn={warn} /> : null}
    <h4 className="pt-h">People</h4>
    <p className="hint">Everyone who has signed in. Admins manage every team; PMs manage their own team; members can change their own name.</p>
    <ul className="pt-list" id="pt-people">{data.people.map(p => <PersonRow key={p.id} p={p} data={data} />)}</ul>
    <Recent data={data} />
  </>;
}
