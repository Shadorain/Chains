// Sprints and story point capacity (#105): a team's sprints (no two overlap) and, per sprint, the story points (SP) the
// PM plans for each person and, later, the SP they completed. Each sprint's working days and each person's OOO days in
// it come from shared/dates.ts with the team's holidays (#104), as everywhere else. Shared team data (#135): each row
// has a rev, a stale change gets 409 with the row as it is now, and every change is logged in team_changes in the
// request's transaction. ext_id and board_id hold a tracker's ids (a Jira sprint and board), so a later sync can
// update these rows instead of adding its own. Only behind a sign-in, like people and teams.
import type { Database } from "bun:sqlite";
import { dayNum, oooDays, today, workdays } from "../shared/dates";
import { can, canSee, type Person } from "./access";
import { logTeamChange } from "./changes";
import { CFG } from "./config";
import { BY_NAME, display, personById, stale } from "./people";
import { head, now, strip, type Dict } from "./compat";
import { personHolidays, teamHolidays, workedDays } from "./holidays";
import { daysOf, type OooRow } from "./ooo";
import { daysOff } from "../shared/timeoff";
import { dateArg, err, type Reply } from "./routes";

// "end" is an SQL keyword, so it is quoted wherever it is named.
export const SPRINTS_SCHEMA = `
CREATE TABLE IF NOT EXISTS sprints(
  id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  name TEXT NOT NULL, start TEXT NOT NULL, "end" TEXT NOT NULL, ext_id TEXT, board_id TEXT, created REAL NOT NULL,
  updated REAL NOT NULL, rev INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS ix_sprints_team ON sprints(team_id, start);
CREATE TABLE IF NOT EXISTS capacity(
  sprint_id INTEGER NOT NULL REFERENCES sprints(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  planned_sp REAL, completed_sp REAL, ext_id TEXT, updated_by INTEGER, updated REAL NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(sprint_id, person_id));
CREATE TABLE IF NOT EXISTS capacity_ack(
  sprint_id INTEGER NOT NULL REFERENCES sprints(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  ack_ooo_days INTEGER NOT NULL, PRIMARY KEY(sprint_id, person_id));
`;

export interface SprintRow { id: number; team_id: number; name: string; start: string; end: string; ext_id: string | null; board_id: string | null; created: number; updated: number; rev: number }
interface CapRow { sprint_id: number; person_id: number; planned_sp: number | null; base_sp: number | null; completed_sp: number | null; synced_sp: number | null; ext_id: string | null; updated_by: number | null; updated: number; rev: number }

const NOT_ALLOWED = "Only an admin or the team's PM can change sprints and story points";
/** The longest a sprint may run. */
export const MAX_DAYS = 120;
/** The most SP one person may be given in one sprint. */
const MAX_SP = 999;

export const sprintById = (con: Database, id: number) => con.query("SELECT * FROM sprints WHERE id=?").get(id) as SprintRow | null;
export const capRow = (con: Database, s: number, p: number) => con.query("SELECT * FROM capacity WHERE sprint_id=? AND person_id=?").get(s, p) as CapRow | null;

/** The sprint's working days: Mon–Fri minus the team's holidays. */
const sprintDays = (con: Database, s: SprintRow) => workdays(s.start, s.end, teamHolidays(con, s.start, s.end));
const sprintJson = (con: Database, s: SprintRow): Dict =>
  ({ id: s.id, team_id: s.team_id, name: s.name, start: s.start, end: s.end, ext_id: s.ext_id, board_id: s.board_id, rev: s.rev, workdays: sprintDays(con, s) });
// What the change log keeps.
export const sprintRec = (s: SprintRow): Dict => ({ id: s.id, team_id: s.team_id, name: s.name, start: s.start, end: s.end, ext_id: s.ext_id, board_id: s.board_id, rev: s.rev });
const capRec = (s: SprintRow, p: Person, c: CapRow | null): Dict =>
  ({ sprint_id: s.id, sprint: s.name, person_id: p.id, name: display(p), team_id: s.team_id, planned_sp: c?.planned_sp ?? null, base_sp: c?.base_sp ?? null, completed_sp: c?.completed_sp ?? null, ext_id: c?.ext_id ?? null, rev: c?.rev ?? 0 });

/** A team's sprints in date order. */
const teamSprints = (con: Database, team: number) => con.query("SELECT * FROM sprints WHERE team_id=? ORDER BY start, id").all(team) as SprintRow[];

/** SP from the body: null when absent and allowed, else a number from 0 to MAX_SP in halves. */
function spArg(v: unknown, what: string, nullable: boolean): number | null | Reply {
  if (v === null && nullable) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > MAX_SP || !Number.isInteger(v * 2)) {
    return err(400, `${what} must be a number of story points from 0 to ${MAX_SP}, in halves`);
  }
  return v;
}

/** An optional tracker id: text up to 64 characters, or null. */
function extArg(v: unknown, what: string): string | null | Reply {
  if (v === null || v === "") return null;
  return typeof v === "string" && v.length <= 64 ? strip(v) || null : err(400, `${what} must be text, at most 64 characters`);
}

interface SprintFields { name: string; start: string; end: string; ext_id: string | null; board_id: string | null }

/** The sprint's fields from the body, each falling back to `was` (an edit sends only what changed). */
function sprintFields(b: Dict, was: SprintRow | null): SprintFields | Reply {
  let name = was?.name ?? "";
  if (Object.hasOwn(b, "name") || !was) {
    if (typeof b.name !== "string" || !strip(b.name)) return err(400, "A sprint needs a name");
    name = head(strip(b.name), 80);
  }
  const start = Object.hasOwn(b, "start") || !was ? dateArg(b.start, "start") : was.start;
  if (typeof start !== "string") return start;
  const end = Object.hasOwn(b, "end") || !was ? dateArg(b.end, "end") : was.end;
  if (typeof end !== "string") return end;
  if (end < start) return err(400, "end can't be before start");
  if (dayNum(end)! - dayNum(start)! >= MAX_DAYS) return err(400, `A sprint can run at most ${MAX_DAYS} days`);
  const ext = Object.hasOwn(b, "ext_id") ? extArg(b.ext_id, "ext_id") : was?.ext_id ?? null;
  if (Array.isArray(ext)) return ext;
  const board = Object.hasOwn(b, "board_id") ? extArg(b.board_id, "board_id") : was?.board_id ?? null;
  if (Array.isArray(board)) return board;
  return { name, start, end, ext_id: ext, board_id: board };
}

/** 400 when another of the team's sprints shares a day with this one. */
export function overlap(con: Database, team: number, start: string, end: string, skip: number): Reply | null {
  const r = con.query('SELECT name, start, "end" FROM sprints WHERE team_id=? AND start<=? AND "end">=? AND id!=? LIMIT 1').get(team, end, start, skip) as SprintRow | null;
  return r ? err(400, `That overlaps ${r.name}, ${r.start} to ${r.end}`) : null;
}

/** The people a sprint's table lists: the team's members now, and anyone else who has SP in it (they moved team). */
function sprintPeople(con: Database, s: SprintRow): Person[] {
  return con.query(`SELECT * FROM people WHERE team_id=? OR id IN (SELECT person_id FROM capacity WHERE sprint_id=?)
    ORDER BY ${BY_NAME}`).all(s.team_id, s.id) as Person[];
}

/** One person's available SP and flag in a sprint (#106), the one rule every page shows:
 * - available = their full SP − their days off in the sprint (PTO and Holiday working days, #207) + the federal
 *   holidays in it they worked (#208, a working day for them), never below 0 (null with nothing planned). Full SP is
 *   the planned SP as the PM entered it; Accept and Edit on a flag lower planned SP but keep the full SP (base_sp),
 *   so the flag clears and comes back only if the OOO grows;
 * - flag "open" when planned > available, "ack" while a PM's *Keep anyway* still holds (it recorded this many OOO
 *   days; any change to them re-raises it), "" otherwise;
 * - a sprint that has ended is never flagged: it shows the numbers only. */
function capacityFlag(planned: number | null, full: number | null, ooo: number, ack: number | null, ended: boolean): { available_sp: number | null; flag: "" | "open" | "ack" } {
  if (planned === null) return { available_sp: null, flag: "" };
  const available = Math.max(0, (full ?? planned) - ooo);
  return { available_sp: available, flag: ended || available >= planned ? "" : ack === ooo ? "ack" : "open" };
}

/** One sprint's capacity table: a row per person with their SP, their OOO working days in it and the flag from
 * capacityFlag(), and the totals. */
function sprintTable(con: Database, s: SprintRow): Dict {
  const ps = sprintPeople(con, s), ended = s.end < today(CFG.timezone);
  const caps = new Map((con.query("SELECT * FROM capacity WHERE sprint_id=?").all(s.id) as CapRow[]).map(c => [c.person_id, c]));
  const acks = new Map((con.query("SELECT person_id, ack_ooo_days FROM capacity_ack WHERE sprint_id=?").all(s.id) as { person_id: number; ack_ooo_days: number }[]).map(a => [a.person_id, a.ack_ooo_days]));
  // Only whole days off count (#207): PTO and Holiday days; part-day OOO doesn't change capacity.
  const blocks = (con.query('SELECT * FROM ooo WHERE start<=? AND "end">=?').all(s.end, s.start) as OooRow[])
    .flatMap(o => daysOff(daysOf(con, o)).map(d => ({ person_id: o.person_id, start: d.day, end: d.day })));
  const rows = ps.map(p => {
    const c = caps.get(p.id) ?? null;
    // A federal holiday the person worked (#208) is a working day for them: one more SP than the team's sprint.
    const off = oooDays(blocks.filter(o => o.person_id === p.id).map(o => ({ from: o.start, to: o.end })), s.start, s.end, personHolidays(con, p.id, s.start, s.end));
    const worked = workedDays(con, p.id, s.start, s.end).size, net = off - worked;
    return { person_id: p.id, name: display(p), in_team: p.team_id === s.team_id, planned_sp: c?.planned_sp ?? null, base_sp: c?.base_sp ?? null, completed_sp: c?.completed_sp ?? null,
      ext_id: c?.ext_id ?? null, rev: c?.rev ?? 0, ooo_days: off, worked_days: worked, ...capacityFlag(c?.planned_sp ?? null, c?.base_sp ?? null, net, acks.get(p.id) ?? null, ended) };
  });
  const sum = (k: "planned_sp" | "completed_sp" | "available_sp") => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
  return { sprint: sprintJson(con, s), ended, rows,
    totals: { planned_sp: sum("planned_sp"), available_sp: sum("available_sp"), completed_sp: sum("completed_sp"), flagged: rows.filter(r => r.flag === "open").length,
      completed_n: rows.filter(r => r.completed_sp !== null).length } };
}

/** Each of the sprints' totals, for the sprint list: what the picker, the Calendar button's badge and velocity show. */
const withTotals = (con: Database, s: SprintRow): Dict => ({ ...sprintJson(con, s), totals: (sprintTable(con, s) as { totals: Dict }).totals });

/** What one person's OOO does to their capacity: for each of their team's sprints from `from` to `to` that hasn't
 * ended and has SP planned for them, the available SP. Taken before and after an OOO change, so the OOO tab can say
 * "This reduces Sprint 14 capacity from 10 to 7 SP". */
export function availableIn(con: Database, person: Person, from: string, to: string): Map<number, { sprint: string; planned_sp: number; available_sp: number }> {
  const out = new Map<number, { sprint: string; planned_sp: number; available_sp: number }>();
  if (person.team_id === null) return out;
  const list = con.query('SELECT * FROM sprints WHERE team_id=? AND start<=? AND "end">=? AND "end">=? ORDER BY start').all(person.team_id, to, from, today(CFG.timezone)) as SprintRow[];
  for (const s of list) {
    const r = (sprintTable(con, s) as { rows: { person_id: number; planned_sp: number | null; available_sp: number | null }[] }).rows.find(x => x.person_id === person.id);
    if (r?.planned_sp != null) out.set(s.id, { sprint: s.name, planned_sp: r.planned_sp, available_sp: r.available_sp! });
  }
  return out;
}

/** The team a request names (?team= or team_id), else the asker's own. */
function teamArg(v: unknown, me: Person): number | null | Reply {
  if (v === undefined || v === "") return me.team_id;
  const t = Number(v);
  return Number.isInteger(t) ? t : err(400, "team must be a team id");
}

/** Set one person's SP in a sprint and log it. `f` holds only the fields being changed. */
export function setCap(con: Database, me: Person | null, s: SprintRow, p: Person, f: Partial<Pick<CapRow, "planned_sp" | "base_sp" | "completed_sp" | "synced_sp" | "ext_id">>, ts: number): CapRow | null {
  const was = capRow(con, s.id, p.id);
  const next = { planned_sp: was?.planned_sp ?? null, base_sp: was?.base_sp ?? null, completed_sp: was?.completed_sp ?? null, synced_sp: was?.synced_sp ?? null, ext_id: was?.ext_id ?? null, ...f };
  if (was && next.planned_sp === was.planned_sp && next.base_sp === was.base_sp && next.completed_sp === was.completed_sp && next.ext_id === was.ext_id) {
    // Only the value Jira last sent moved (#201): not a change anyone made, so no new revision or log entry.
    if (next.synced_sp !== was.synced_sp) con.query("UPDATE capacity SET synced_sp=? WHERE sprint_id=? AND person_id=?").run(next.synced_sp, s.id, p.id);
    return capRow(con, s.id, p.id);
  }
  if (!was && next.planned_sp === null && next.completed_sp === null && next.ext_id === null) return null;
  con.query(`INSERT INTO capacity(sprint_id, person_id, planned_sp, base_sp, completed_sp, synced_sp, ext_id, updated_by, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(sprint_id, person_id) DO UPDATE SET planned_sp=excluded.planned_sp, base_sp=excluded.base_sp, completed_sp=excluded.completed_sp, synced_sp=excluded.synced_sp, ext_id=excluded.ext_id,
    updated_by=excluded.updated_by, updated=excluded.updated, rev=rev+1`).run(s.id, p.id, next.planned_sp, next.base_sp, next.completed_sp, next.synced_sp, next.ext_id, me?.id ?? null, ts);
  const now_ = capRow(con, s.id, p.id)!;
  logTeamChange(con, me, "capacity", `${s.id}:${p.id}`, s.team_id, was && capRec(s, p, was), capRec(s, p, now_), ts);
  return now_;
}

/** /api/sprints and /api/capacity. null for any other path. */
export function routeSprints(method: string, p: string[], q: Map<string, string>, b: Dict, con: Database, me: Person | null): Reply | null {
  if (p[0] !== "sprints" && p[0] !== "capacity" && p[0] !== "velocity") return null;
  if (!me) return err(404, "Sprints need a sign-in proxy (--trust-user-header)");
  if (p[0] === "velocity") {
    if (p.length !== 1 || method !== "GET") return err(404, "Unknown endpoint");
    const team = teamArg(q.get("team"), me);
    if (Array.isArray(team)) return team;
    if (team === null || !can(me, "team", { team_id: team })) return err(403, "Only an admin or the team's PM can see velocity per person");
    return [velocity(con, team), 200];
  }
  if (p[0] === "sprints") {
    if (p.length === 1 && method === "GET") {
      const team = teamArg(q.get("team"), me);
      if (Array.isArray(team)) return team;
      if (team !== null && team !== me.team_id && !canSee(me, { team_id: team })) return err(403, "You can only see your own team's sprints");
      const list = team === null ? [] : teamSprints(con, team);
      return [{ team_id: team, can_edit: team !== null && can(me, "team", { team_id: team }), sprints: list.map(s => withTotals(con, s)) }, 200];
    }
    if (p.length === 1 && method === "POST") {
      const team = teamArg(b.team_id, me);
      if (Array.isArray(team)) return team;
      if (team === null) return err(400, "You are not on a team, so there is nowhere to add a sprint");
      if (!con.query("SELECT 1 FROM teams WHERE id=?").get(team)) return err(404, "Team not found");
      if (!can(me, "team", { team_id: team })) return err(403, NOT_ALLOWED);
      const f = sprintFields(b, null);
      if (Array.isArray(f)) return f;
      const clash = overlap(con, team, f.start, f.end, 0);
      if (clash) return clash;
      const ts = now();
      const id = Number(con.query('INSERT INTO sprints(team_id, name, start, "end", ext_id, board_id, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(team, f.name, f.start, f.end, f.ext_id, f.board_id, ts, ts).lastInsertRowid);
      const s = sprintById(con, id)!;
      logTeamChange(con, me, "sprint", id, team, null, sprintRec(s), ts);
      return [sprintJson(con, s), 201];
    }
    if (p.length !== 2) return err(404, "Unknown endpoint");
    const s = Number.isInteger(Number(p[1])) ? sprintById(con, Number(p[1])) : null;
    if (!s || !canSee(me, { team_id: s.team_id })) return err(404, "Sprint not found");
    if (method === "GET") return [sprintJson(con, s), 200];
    if (method !== "PATCH" && method !== "DELETE") return err(404, "Unknown endpoint");
    if (!can(me, "team", { team_id: s.team_id })) return err(403, NOT_ALLOWED);
    const conflict = stale(con, b, "sprint", s.rev, s.id, () => sprintJson(con, s));
    if (conflict) return conflict;
    const ts = now();
    if (method === "DELETE") {
      con.query("DELETE FROM sprints WHERE id=?").run(s.id);
      logTeamChange(con, me, "sprint", s.id, s.team_id, sprintRec(s), null, ts);
      return [{ deleted: s.id }, 200];
    }
    const f = sprintFields(b, s);
    if (Array.isArray(f)) return f;
    if (f.name !== s.name || f.start !== s.start || f.end !== s.end || f.ext_id !== s.ext_id || f.board_id !== s.board_id) {
      const clash = overlap(con, s.team_id, f.start, f.end, s.id);
      if (clash) return clash;
      con.query('UPDATE sprints SET name=?, start=?, "end"=?, ext_id=?, board_id=?, updated=?, rev=rev+1 WHERE id=?').run(f.name, f.start, f.end, f.ext_id, f.board_id, ts, s.id);
      logTeamChange(con, me, "sprint", s.id, s.team_id, sprintRec(s), sprintRec(sprintById(con, s.id)!), ts);
    }
    return [sprintJson(con, sprintById(con, s.id)!), 200];
  }
  // /api/capacity?sprint=N, /api/capacity/N/copy, /api/capacity/N/<person>
  const sid = p.length === 1 ? Number(q.get("sprint")) : Number(p[1]);
  const s = Number.isInteger(sid) ? sprintById(con, sid) : null;
  if (!s || !canSee(me, { team_id: s.team_id })) return err(404, "Sprint not found");
  const edit = can(me, "team", { team_id: s.team_id });
  if (p.length === 1 && method === "GET") {
    // Members see everyone's planned SP and OOO days, but only their own completed SP (and the team's total).
    const t = sprintTable(con, s) as { rows: Dict[] };
    if (!edit) for (const r of t.rows) if (r.person_id !== me.id) r.completed_sp = null;
    return [{ ...t, can_edit: edit }, 200];
  }
  const ack = p.length === 4 && p[3] === "ack";
  if (ack ? method !== "POST" && method !== "DELETE" : p.length !== 3 || (p[2] === "copy" ? method !== "POST" : method !== "PATCH")) return err(404, "Unknown endpoint");
  if (!edit) return err(403, NOT_ALLOWED);
  const ts = now();
  if (p[2] === "copy") {
    const prev = con.query("SELECT * FROM sprints WHERE team_id=? AND start<? ORDER BY start DESC LIMIT 1").get(s.team_id, s.start) as SprintRow | null;
    if (!prev) return err(400, "There is no earlier sprint to copy from");
    const from = con.query("SELECT c.person_id, COALESCE(c.base_sp, c.planned_sp) planned_sp FROM capacity c JOIN people p ON p.id=c.person_id WHERE c.sprint_id=? AND p.team_id=? AND c.planned_sp IS NOT NULL")
      .all(prev.id, s.team_id) as { person_id: number; planned_sp: number }[];
    for (const c of from) setCap(con, me, s, personById(con, c.person_id)!, { planned_sp: c.planned_sp, base_sp: null }, ts);
    return [{ ...sprintTable(con, s), can_edit: edit, copied_from: prev.id }, 200];
  }
  const person = Number.isInteger(Number(p[2])) ? personById(con, Number(p[2])) : null;
  if (!person || (person.team_id !== s.team_id && !capRow(con, s.id, person.id))) return err(404, "That person is not in the sprint's team");
  if (ack) return keepAnyway(con, me, s, person, method === "POST");
  const was = capRow(con, s.id, person.id);
  const conflict = stale(con, b, "capacity", was?.rev ?? 0, `${s.id}:${person.id}`, () => capRec(s, person, was));
  if (conflict) return conflict;
  const f: Partial<Pick<CapRow, "planned_sp" | "base_sp" | "completed_sp" | "ext_id">> = {};
  for (const k of ["planned_sp", "completed_sp"] as const) {
    if (!Object.hasOwn(b, k)) continue;
    const v = spArg(b[k], k, true);
    if (Array.isArray(v)) return v;
    f[k] = v;
  }
  // Accept or Edit on a flag (resolve) lowers the plan but keeps the full SP that available is counted from. Later
  // changes keep it too while planned stays at or below it; only a plan above the full SP becomes the new full SP.
  if (Object.hasOwn(b, "resolve") && typeof b.resolve !== "boolean") return err(400, "resolve must be true or false");
  if (Object.hasOwn(f, "planned_sp")) {
    const keep = f.planned_sp !== null && (b.resolve === true || (was?.base_sp != null && f.planned_sp! <= was.base_sp));
    f.base_sp = keep ? was?.base_sp ?? was?.planned_sp ?? null : null;
  }
  if (Object.hasOwn(b, "ext_id")) {
    const v = extArg(b.ext_id, "ext_id");
    if (Array.isArray(v)) return v;
    f.ext_id = v;
  }
  setCap(con, me, s, person, f, ts);
  const t = sprintTable(con, s) as { rows: Dict[] };
  return [t.rows.find(r => r.person_id === person.id), 200];
}

/** Keep anyway (#106): acknowledge a person's flag at today's OOO days (POST), or take that back (DELETE). */
function keepAnyway(con: Database, me: Person, s: SprintRow, p: Person, on: boolean): Reply {
  const row = () => (sprintTable(con, s) as { rows: Dict[] }).rows.find(r => r.person_id === p.id)!;
  const r = row(), was = con.query("SELECT ack_ooo_days FROM capacity_ack WHERE sprint_id=? AND person_id=?").get(s.id, p.id) as { ack_ooo_days: number } | null;
  if (on && r.flag === "") return err(400, "There is nothing to keep: the planned SP fits");
  const rec = (days: number | null): Dict | null => (days === null ? null : { sprint_id: s.id, sprint: s.name, person_id: p.id, name: display(p), team_id: s.team_id, planned_sp: r.planned_sp, ack_ooo_days: days });
  const next = on ? (r.ooo_days as number) - (r.worked_days as number) : null;
  if ((was?.ack_ooo_days ?? null) !== next) {
    if (on) con.query("INSERT INTO capacity_ack(sprint_id, person_id, ack_ooo_days) VALUES (?, ?, ?) ON CONFLICT(sprint_id, person_id) DO UPDATE SET ack_ooo_days=excluded.ack_ooo_days").run(s.id, p.id, next);
    else con.query("DELETE FROM capacity_ack WHERE sprint_id=? AND person_id=?").run(s.id, p.id);
    logTeamChange(con, me, "capacity_ack", `${s.id}:${p.id}`, s.team_id, rec(was?.ack_ooo_days ?? null), rec(next), now());
  }
  return [row(), 200];
}

/** How many ended sprints velocity looks back over (#107). */
const VELOCITY_SPRINTS = 8;

/** Per-person velocity (#107): each person's planned and completed SP over the team's last VELOCITY_SPRINTS ended
 * sprints, oldest first. Only the team's PM and admins see it. */
function velocity(con: Database, team: number): Dict {
  const ended = (con.query('SELECT * FROM sprints WHERE team_id=? AND "end"<? ORDER BY start DESC LIMIT ?').all(team, today(CFG.timezone), VELOCITY_SPRINTS) as SprintRow[]).reverse();
  const tables = ended.map(s => sprintTable(con, s) as { rows: { person_id: number; name: string; in_team: boolean; planned_sp: number | null; completed_sp: number | null }[] });
  const people = new Map<number, { person_id: number; name: string; in_team: boolean; sprints: { planned_sp: number | null; completed_sp: number | null }[] }>();
  tables.forEach((t, i) => {
    for (const r of t.rows) {
      if (r.planned_sp === null && r.completed_sp === null && !r.in_team) continue;
      const p = people.get(r.person_id) ?? { person_id: r.person_id, name: r.name, in_team: r.in_team, sprints: ended.map(() => ({ planned_sp: null, completed_sp: null })) };
      p.sprints[i] = { planned_sp: r.planned_sp, completed_sp: r.completed_sp };
      people.set(r.person_id, p);
    }
  });
  return { sprints: ended.map(s => ({ id: s.id, name: s.name, start: s.start, end: s.end })),
    people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })) };
}
