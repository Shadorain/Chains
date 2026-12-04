// The Calendar's sprints and story point capacity (#105), shared team data behind a sign-in only. Loaded whenever the
// people lists load (on sign-in, on a demo switch, and when the team change counter moves, #135), so they are live the
// same way; null without a sign-in. Who may change them comes from the server (`can_edit`), which enforces it.
import { todayIso } from '../model/core';
import { api, ApiError } from './api';
import { cell } from './cell';
import { calPick } from './ooo';
import { toast } from './store';
import { people } from './team';

/** workdays: Mon–Fri from start to end, minus the team's holidays. ext_id and board_id: a tracker's ids, for later. */
export interface Sprint { id: number; team_id: number; name: string; start: string; end: string; ext_id: string | null; board_id: string | null; rev: number; workdays: number }
export interface Sprints { team_id: number | null; can_edit: boolean; sprints: Sprint[] }
/** One person's SP in a sprint; rev 0 until anything is set. ooo_days: their OOO working days in the sprint. */
export interface CapRow { person_id: number; name: string; in_team: boolean; planned_sp: number | null; completed_sp: number | null; ext_id: string | null; rev: number; ooo_days: number }
export interface CapTable { sprint: Sprint; can_edit: boolean; rows: CapRow[]; totals: { planned_sp: number; completed_sp: number } }

/** Which Calendar tab shows. View state, never saved. */
export const calTab = cell<'ooo' | 'cap'>('ooo');
export const sprints = cell<Sprints | null>(null);
/** The sprint picked on the Capacity tab; null: the current one. */
export const capPick = cell<number | null>(null);
export const capTable = cell<CapTable | null>(null);

/** The sprint today falls in, else the next one, else the last. */
export function currentSprint(list: readonly Sprint[], today: string): Sprint | undefined {
  return list.find(s => s.end >= today) ?? list[list.length - 1];
}

let asked = 0;
/** Load the team's sprints and the picked sprint's table; a reply to an older request is dropped. */
export async function loadSprints(): Promise<void> {
  const n = ++asked, me = people.get(), { team } = calPick.get();
  if (!me) { sprints.set(null); capTable.set(null); return }
  const list = await api<Sprints>('GET', '/api/sprints' + (team === undefined || team === null ? '' : '?team=' + team));
  if (n !== asked) return;
  sprints.set(list);
  const pick = capPick.get(), s = list.sprints.find(x => x.id === pick) ?? currentSprint(list.sprints, todayIso());
  const t = s ? await api<CapTable>('GET', '/api/capacity?sprint=' + s.id) : null;
  if (n === asked) capTable.set(t);
}
const reload = () => { loadSprints().catch((e: Error) => toast('Couldn\'t load the sprints: ' + e.message)) };
people.subscribe(reload);
calPick.subscribe(reload);
capPick.subscribe(reload);

/** Make a change, then load again. A 409 means someone saved first: say who, and show theirs. Other errors reach the
 * caller, which shows them by the form. */
async function change(method: string, url: string, body: unknown, what: string) {
  try { await api(method, url, body) } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 409) throw e;
    const by = typeof e.body.updated_by === 'string' ? e.body.updated_by : 'Someone';
    toast(`${by} changed ${what} just now, so your change wasn't saved. Showing theirs.`);
  }
  await loadSprints();
}
export interface SprintFields { name: string; start: string; end: string }
export async function addSprint(team: number, f: SprintFields) {
  const s = await api<Sprint>('POST', '/api/sprints', { team_id: team, ...f });
  capPick.set(s.id);
}
export const editSprint = (s: Sprint, f: SprintFields) => change('PATCH', '/api/sprints/' + s.id, { ...f, rev: s.rev }, s.name);
export async function deleteSprint(s: Sprint) {
  await change('DELETE', '/api/sprints/' + s.id, { rev: s.rev }, s.name);
  if (capPick.get() === s.id) capPick.set(null);
}
/** Set one person's planned or completed SP (null clears it). */
// One SP edit per row at a time: each waits for the one before and sends the rev that one's reply returned, so quick
// edits (three ArrowUps) don't conflict with each other.
const rowRev = new Map<string, number>(), rowQueue = new Map<string, Promise<void>>();
export function setSp(s: Sprint, r: CapRow, k: 'planned_sp' | 'completed_sp', v: number | null): Promise<void> {
  const key = `${s.id}:${r.person_id}`;
  const run = async () => {
    const rev = Math.max(rowRev.get(key) ?? 0, r.rev);
    try {
      const row = await api<CapRow>('PATCH', `/api/capacity/${key.replace(':', '/')}`, { [k]: v, rev });
      rowRev.set(key, row.rev);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 409) throw e;
      const by = typeof e.body.updated_by === 'string' ? e.body.updated_by : 'Someone';
      toast(`${by} changed ${r.name}'s SP just now, so your change wasn't saved. Showing theirs.`);
    }
  };
  const p = (rowQueue.get(key) ?? Promise.resolve()).then(run, run);
  rowQueue.set(key, p.catch(() => {}));
  return p.then(() => loadSprints());
}
export const copyForward = (s: Sprint) => change('POST', `/api/capacity/${s.id}/copy`, {}, 'the SP');
