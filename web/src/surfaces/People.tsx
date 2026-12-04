// Settings > People & teams (#102), shown only behind a sign-in. Everyone sees the lists; the controls each person
// may use follow the server's `can` answers (admins: everything; PMs: their own team; members: their own name).
import { useState } from 'react';
import { toast } from '../state/store';
import { addTeam, deleteTeam, editPerson, people, renameTeam, ROLE_LABEL, type People as P, type Person, type Role, type Team } from '../state/team';
import { IconButton } from '../ui/controls';
import { Select } from '../ui/fields';
import { CommitInput } from './edparts';

/** Run a change; its error, if any, goes to a toast. */
const run = (p: Promise<void>) => { p.catch((e: Error) => toast(e.message)) };
export const teamSize = (t: Team) => `${t.name} · ${t.size} ${t.size === 1 ? 'person' : 'people'}`;

function TeamRow({ t }: { t: Team }) {
  const canRename = t.can.includes('rename');
  return <li className="pt-row" data-team={t.id}>
    {canRename ? <CommitInput className="pt-name" aria-label={`Team name, ${t.name}`} value={t.name} onCommit={v => { if (v.trim() && v.trim() !== t.name) run(renameTeam(t.id, v)) }} /> : <span className="pt-name">{t.name}</span>}
    <span className="pt-meta">{`${t.size} ${t.size === 1 ? 'person' : 'people'}`}</span>
    {t.can.includes('delete') ? <IconButton icon="trash" className="sm" label={`Delete team ${t.name}`} tip="Delete this team. Its people and plans are left with no team." onClick={() => run(deleteTeam(t.id))} /> : null}
  </li>;
}

function NewTeam() {
  const [name, setName] = useState('');
  const add = () => { const n = name.trim(); if (n) run(addTeam(n).then(() => setName(''))) };
  return <div className="pt-add"><input id="pt-new" className="pt-name" placeholder="New team name" aria-label="New team name" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }} /><button className="btn" id="pt-new-add" disabled={!name.trim()} onClick={add}>Add team</button></div>;
}

function PersonRow({ p, data }: { p: Person; data: P }) {
  const may = (k: Person['can'][number]) => p.can.includes(k);
  // A PM can only put people in their own team; an admin in any.
  const teams = data.me.role === 'admin' ? data.teams : data.teams.filter(t => t.id === data.me.team_id || t.id === p.team_id);
  const teamName = data.teams.find(t => t.id === p.team_id)?.name ?? 'No team';
  const roles: Role[] = data.me.role === 'admin' ? ['admin', 'pm', 'member'] : ['pm', 'member'];
  return <li className="pt-row pt-person" data-person={p.id}>
    <span className="pt-who">
      {may('name') ? <CommitInput className="pt-name" aria-label={`Display name for ${p.login}`} value={p.name} placeholder={p.login} onCommit={v => { if (v.trim() !== p.name) run(editPerson(p.id, { name: v })) }} /> : <span className="pt-name">{p.name}</span>}
      <span className="pt-meta">{p.login}{p.id === data.me.id ? ' (you)' : ''}</span>
    </span>
    {may('team') ? <Select className="pt-sel" aria-label={`Team for ${p.name}`} value={String(p.team_id ?? '')} onChange={v => run(editPerson(p.id, { team_id: v ? +v : null }))}
      options={[{ v: '', l: 'No team' }, ...teams.map(t => ({ v: String(t.id), l: t.name }))]} /> : <span className="pt-sel pt-ro">{teamName}</span>}
    {may('role') ? <Select className="pt-sel" aria-label={`Role for ${p.name}`} value={p.role} onChange={v => run(editPerson(p.id, { role: v as Role }))}
      options={roles.map(r => ({ v: r, l: ROLE_LABEL[r] }))} /> : <span className="pt-sel pt-ro">{ROLE_LABEL[p.role]}</span>}
  </li>;
}

const YOU: Record<Role, string> = { admin: 'an admin', pm: 'the PM', member: 'a member' };
export const NO_TEAM = 'You are not on a team yet. Ask your PM to add you to a team.';

export function PeopleTeams() {
  const data = people.use();
  if (!data) return <p className="muted">Loading people and teams…</p>;
  const { me, team } = data;
  return <>
    <h3>People &amp; teams</h3>
    <p className="hint" id="pt-you">{team ? `You are ${YOU[me.role]} in ${teamSize(team)}.` : me.role === 'admin' ? 'You are an admin and not on a team.' : NO_TEAM}</p>
    <h4 className="pt-h">Teams</h4>
    {data.teams.length ? <ul className="pt-list" id="pt-teams">{data.teams.map(t => <TeamRow key={t.id} t={t} />)}</ul> : <p className="hint">No teams yet.</p>}
    {data.canCreateTeam ? <NewTeam /> : null}
    <h4 className="pt-h">People</h4>
    <p className="hint">Everyone who has signed in. Admins manage every team; PMs manage their own team; members can change their own name.</p>
    <ul className="pt-list" id="pt-people">{data.people.map(p => <PersonRow key={p.id} p={p} data={data} />)}</ul>
  </>;
}
