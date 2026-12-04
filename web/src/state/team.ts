// People and teams (#102), behind a sign-in only: who you are, the people list and the teams. Loaded when the store
// learns who is signed in (and again when demo sign-in switches person); null without a sign-in, so nothing shows.
// What each person may change comes from the server (`can`), which also enforces it.
import { api } from './api';
import { cell } from './cell';
import { store, toast } from './store';

export type Role = 'admin' | 'pm' | 'member';
export interface Person { id: number; login: string; name: string; team_id: number | null; role: Role; can: ('name' | 'team' | 'role')[] }
export interface Team { id: number; name: string; size: number; can: ('rename' | 'delete')[] }
export interface People { me: Person; team: Team | null; canCreateTeam: boolean; people: Person[]; teams: Team[] }
interface Me { signin: boolean; person: Person | null; team: Team | null; can_create_team?: boolean }

export const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', pm: 'PM', member: 'Member' };
export const people = cell<People | null>(null);

let asked = 0;
/** Fetch everything again; a reply to an older request (someone else signed in since) is dropped. */
export async function loadPeople(): Promise<void> {
  const n = ++asked;
  if (store.get().signin === null) { people.set(null); return }
  const [me, ps, ts] = await Promise.all([api<Me>('GET', '/api/me'), api<Person[]>('GET', '/api/people'), api<Team[]>('GET', '/api/teams')]);
  if (n !== asked || !me.person) return;
  people.set({ me: me.person, team: me.team, canCreateTeam: !!me.can_create_team, people: ps, teams: ts });
}

/** Make a change, then load the lists again. Errors reach the caller, which shows them. */
async function change(method: string, url: string, body?: unknown) { await api(method, url, body); await loadPeople() }
export const addTeam = (name: string) => change('POST', '/api/teams', { name });
export const renameTeam = (id: number, name: string) => change('PATCH', '/api/teams/' + id, { name });
export const deleteTeam = (id: number) => change('DELETE', '/api/teams/' + id);
export const editPerson = (id: number, patch: { name?: string; team_id?: number | null; role?: Role }) => change('PATCH', '/api/people/' + id, patch);

// Whoever is signed in decides what loads: on boot, and on every demo switch.
let seen: string | null = null;
store.subscribe(() => {
  const s = store.get().signin;
  if (s === seen) return;
  seen = s;
  loadPeople().catch((e: Error) => { people.set(null); toast('Couldn\'t load people and teams: ' + e.message) });
});
