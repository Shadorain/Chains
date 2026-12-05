// Time off (#103, #207): the days each person is away, shared with their team. An entry is a range of days, stored as
// YYYY-MM-DD in the server's time zone, both ends included, and each working day in it has a type (shared/timeoff.ts):
// part-day OOO with a from and a to time, or a whole day of PTO or Holiday. The types are kept in `ooo.days` (JSON,
// one item per working day); an entry saved before types has none, and reads as PTO (Out of office) or Holiday
// (Floating holiday) on every working day (decision 76). Shared team data (#135): each row has a rev, a stale change gets 409 with
// the row as it is now, and every change is logged in team_changes in the request's transaction. Only behind a
// sign-in, like people and teams.
import type { Database } from "bun:sqlite";
import { dayNum, today, workdays } from "../shared/dates";
import { can, canSee, type Person } from "./access";
import { logTeamChange } from "./changes";
import { CFG } from "./config";
import { teamHolidays } from "./holidays";
import { BY_NAME, display, personById, stale } from "./people";
import { availableIn } from "./sprints";
import { balance, defaultAllowance, floatingOn, overAllowance } from "./floating";
import { badDays, cleanDays, entryDays, shiftDays, workingDays, type DaySpec, type DayType } from "../shared/timeoff";
import { head, now, strip, type Dict } from "./compat";
import { dateArg, err, type Reply } from "./routes";

// "end" is an SQL keyword, so it is quoted wherever it is named.
export const OOO_SCHEMA = `
CREATE TABLE IF NOT EXISTS ooo(
  id INTEGER PRIMARY KEY AUTOINCREMENT, person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  start TEXT NOT NULL, "end" TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_by INTEGER, created REAL NOT NULL,
  updated REAL NOT NULL, rev INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS ix_ooo_person ON ooo(person_id, start);
`;

export interface OooRow { id: number; person_id: number; start: string; end: string; note: string; kind: "ooo" | "floating"; days: string | null; created_by: number | null; created: number; updated: number; rev: number }

const NOT_ALLOWED = "Only an admin, the team's PM or the person themselves can change their OOO";
/** The longest span one OOO entry, or one calendar request, may cover. */
const MAX_DAYS = 366;

const oooById = (con: Database, id: number) => con.query("SELECT * FROM ooo WHERE id=?").get(id) as OooRow | null;
/** The type an entry saved before types (#207) has on every working day. */
const legacy = (r: Pick<OooRow, "kind">): DayType => (r.kind === "floating" ? "holiday" : "pto");
/** Each working day of `r` with its type; `hol`: the team's holidays over it, when the caller has them. */
export const daysOf = (con: Database, r: OooRow, hol = teamHolidays(con, r.start, r.end)): DaySpec[] =>
  entryDays(r.start, r.end, r.days === null ? null : JSON.parse(r.days) as DaySpec[], legacy(r), hol);
const oooJson = (con: Database, r: OooRow, hol?: Set<string>): Dict => ({ id: r.id, person_id: r.person_id, start: r.start, end: r.end, note: r.note, days: daysOf(con, r, hol), rev: r.rev, updated: r.updated });
// What the change log keeps: whose it is, by name and team as they were then.
const oooRec = (con: Database, r: OooRow, p: Person): Dict => ({ id: r.id, person_id: p.id, name: display(p), team_id: p.team_id, start: r.start, end: r.end, note: r.note, days: daysOf(con, r), rev: r.rev });

/** May `me` change `p`'s OOO? Their own, their team's PM, or an admin. */
const mayEdit = (me: Person, p: Person) => can(me, "self", { team_id: p.team_id, person_id: p.id });

type Fields = { start: string; end: string; note: string; days: DaySpec[] };

/** start, end, note and the days' types from the body, each falling back to `was` (an edit sends only what changed).
 * `days` lists working days with their types; a working day it leaves out, or every one when there is no `days`,
 * takes `type` (PTO when not given). An edit that sends new dates without days keeps each day's type: a move
 * shifts them with the entry, a resize gives the new days the type of the nearest one. */
function fields(con: Database, b: Dict, was: OooRow | null): Fields | Reply {
  const start = Object.hasOwn(b, "start") || !was ? dateArg(b.start, "start") : was.start;
  if (typeof start !== "string") return start;
  const end = Object.hasOwn(b, "end") || !was ? dateArg(b.end, "end") : was.end;
  if (typeof end !== "string") return end;
  if (end < start) return err(400, "end can't be before start");
  if (dayNum(end)! - dayNum(start)! >= MAX_DAYS) return err(400, `OOO can cover at most ${MAX_DAYS} days`);
  let note = was?.note ?? "";
  if (Object.hasOwn(b, "note")) {
    if (typeof b.note !== "string") return err(400, "note must be text");
    note = head(strip(b.note), 80);
  }
  const type = b.type ?? "pto";
  if (type !== "pto" && type !== "holiday") return err(400, 'type must be "pto" or "holiday" (OOO is given per day, with times)');
  const hol = teamHolidays(con, start, end);
  let days: DaySpec[];
  if (Object.hasOwn(b, "days")) {
    const bad = badDays(b.days, workingDays(start, end, hol));
    if (bad) return err(400, bad);
    const given = new Map((b.days as DaySpec[]).map(d => [d.day, d]));
    days = workingDays(start, end, hol).map(day => given.get(day) ?? { day, type });
  } else if (!was || Object.hasOwn(b, "type")) {
    days = entryDays(start, end, null, type, hol);
  } else {
    // An entry parked on days with no working day keeps its types as stored (see below).
    const own = daysOf(con, was), prev = own.length || was.days === null ? own : JSON.parse(was.days) as DaySpec[], k = dayNum(start)! - dayNum(was.start)!;
    const moved = k !== 0 && dayNum(end)! - dayNum(was.end)! === k;
    days = entryDays(start, end, prev.length ? (moved ? shiftDays(prev, k) : prev) : null, legacy(was), hol);
    // Moved onto days with no working day (a weekend, a holiday): keep the shifted days as they are, so the next move
    // still has their types.
    if (moved && !days.length && prev.length) days = shiftDays(prev, k);
  }
  return { start, end, note, days: cleanDays(days) };
}

/** 400 when the person already has OOO on one of these days: one entry per day keeps the calendar readable. */
function overlap(con: Database, person: number, start: string, end: string, skip: number): Reply | null {
  const r = con.query('SELECT start, "end" FROM ooo WHERE person_id=? AND start<=? AND "end">=? AND id!=? LIMIT 1').get(person, end, start, skip) as { start: string; end: string } | null;
  return r ? err(400, `That overlaps OOO already marked from ${r.start} to ${r.end}`) : null;
}

/** The sprints whose available SP an OOO change moved (#106), for the OOO tab's note: `before` taken with
 * availableIn() over the days the change touches, before it was made. */
function capacityMoved(con: Database, p: Person, from: string, to: string, before: ReturnType<typeof availableIn>): Dict[] {
  return [...availableIn(con, p, from, to)].flatMap(([id, a]) => {
    const was = before.get(id);
    return was && was.available_sp !== a.available_sp ? [{ sprint_id: id, sprint: a.sprint, planned_sp: a.planned_sp, from: was.available_sp, to: a.available_sp }] : [];
  });
}

/** Floating holidays (#149) for the calendar: the balances in `year` that `me` may see (their own; a PM's or admin's,
 * the team shown), and from 1 November of this year, who still has days left to use by 31 December. null while no
 * allowance is set anywhere, so the page hides the feature. */
function floatingView(con: Database, me: Person, ps: Person[], year: number, day: string): Dict | null {
  if (!floatingOn(con)) return null;
  const mine = ps.filter(x => x.id === me.id || can(me, "team", { team_id: x.team_id }));
  const thisYear = +day.slice(0, 4);
  const left = day.slice(5) >= "11-01" ? mine.map(x => balance(con, x, thisYear)).filter(x => x.left > 0) : [];
  return {
    year, default: defaultAllowance(con), can_set_default: me.role === "admin",
    people: mine.map(x => ({ ...balance(con, x, year), can_set: can(me, "team", { team_id: x.team_id }) && (x.role !== "admin" || me.role === "admin") })),
    reminder: left.length ? { year: thisYear, by: `${thisYear}-12-31`, people: left.map(x => ({ person_id: x.person_id, name: x.name, left: x.left })) } : null,
  };
}

/** The people whose rows the calendar shows: a team's members, or just `me` for someone with no team. */
function rows(con: Database, me: Person, team: number | null): Person[] {
  if (team === null) return [me];
  return con.query(`SELECT * FROM people WHERE team_id=? ORDER BY ${BY_NAME}`).all(team) as Person[];
}

/** /api/ooo. null for any other path. */
export function routeOoo(method: string, p: string[], q: Map<string, string>, b: Dict, con: Database, me: Person | null): Reply | null {
  if (p[0] !== "ooo") return null;
  if (!me) return err(404, "OOO needs a sign-in proxy (--trust-user-header)");
  if (p.length === 1 && method === "GET") {
    // Everyone sees their own team; an admin may ask for any team.
    const t = q.get("team");
    const team = t === undefined || t === "" ? me.team_id : Number(t);
    if (team !== null && !Number.isInteger(team)) return err(400, "team must be a team id");
    if (team !== me.team_id && !(team !== null && canSee(me, { team_id: team }))) return err(403, "You can only see your own team's calendar");
    const day = today(CFG.timezone);
    const from = dateArg(q.get("from") ?? day, "from"), to = dateArg(q.get("to") ?? q.get("from") ?? day, "to");
    if (typeof from !== "string") return from;
    if (typeof to !== "string") return to;
    if (to < from || dayNum(to)! - dayNum(from)! >= MAX_DAYS) return err(400, `from and to must be in order and at most ${MAX_DAYS} days apart`);
    // The Month view (#191) asks from the Sunday before the 1st, which can be in the year before: it names the year.
    const y = q.get("year") ?? from.slice(0, 4);
    if (!/^\d{4}$/.test(y)) return err(400, "year must be a four-digit year");
    const year = Number(y);
    const ps = rows(con, me, team), ids = ps.map(x => x.id), marks = ids.map(() => "?").join(",");
    const list = con.query(`SELECT * FROM ooo WHERE person_id IN (${marks}) AND start<=? AND "end">=? ORDER BY start, id`).all(...ids, to, from) as OooRow[];
    // "Out today" is about your own team, whichever team an admin is looking at.
    const own = team === me.team_id ? ids : rows(con, me, me.team_id).map(x => x.id), ownMarks = own.map(() => "?").join(",");
    // Out means a PTO or Holiday day today (#207): someone away for part of the day is still in.
    const out = new Set((con.query(`SELECT * FROM ooo WHERE person_id IN (${ownMarks}) AND start<=? AND "end">=?`).all(...own, day, day) as OooRow[])
      .filter(o => daysOf(con, o).some(d => d.day === day && d.type !== "ooo")).map(o => o.person_id)).size;
    // Each entry's working days: weekends and the team's holidays (#104) don't count.
    const hol = list.length ? teamHolidays(con, list[0]!.start, list.reduce((m, o) => (o.end > m ? o.end : m), list[0]!.end)) : new Set<string>();
    return [{
      team_id: team, today: day, from, to, out_today: out,
      people: ps.map(x => ({ id: x.id, name: display(x), role: x.role, can_edit: mayEdit(me, x) })),
      ooo: list.map(o => ({ ...oooJson(con, o, hol), workdays: workdays(o.start, o.end, hol) })),
      floating: floatingView(con, me, ps, year, day),
    }, 200];
  }
  if (p.length === 1 && method === "POST") {
    const pid = b.person_id ?? me.id;
    const person = typeof pid === "number" && Number.isInteger(pid) ? personById(con, pid) : null;
    if (!person) return err(404, "Person not found");
    if (!mayEdit(me, person)) return err(403, NOT_ALLOWED);
    const f = fields(con, b, null);
    if (Array.isArray(f)) return f;
    const clash = overlap(con, person.id, f.start, f.end, 0) ?? overAllowance(con, person, f.days, 0);
    if (clash) return clash;
    const ts = now(), before = availableIn(con, person, f.start, f.end);
    const id = Number(con.query('INSERT INTO ooo(person_id, start, "end", note, days, created_by, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(person.id, f.start, f.end, f.note, JSON.stringify(f.days), me.id, ts, ts).lastInsertRowid);
    const r = oooById(con, id)!;
    logTeamChange(con, me, "ooo", id, person.team_id, null, oooRec(con, r, person), ts);
    return [{ ...oooJson(con, r), capacity: capacityMoved(con, person, f.start, f.end, before) }, 201];
  }
  if (p.length !== 2) return err(404, "Unknown endpoint");
  const id = Number(p[1]);
  const r = Number.isInteger(id) ? oooById(con, id) : null;
  const person = r && personById(con, r.person_id);
  // Someone else's team's OOO is not there, as far as they can tell.
  if (!r || !person || !canSee(me, { team_id: person.team_id, person_id: person.id })) return err(404, "OOO not found");
  if (method !== "PATCH" && method !== "DELETE") return err(404, "Unknown endpoint");
  if (!mayEdit(me, person)) return err(403, NOT_ALLOWED);
  const conflict = stale(con, b, "ooo", r.rev, r.id, () => oooJson(con, r));
  if (conflict) return conflict;
  const ts = now();
  if (method === "DELETE") {
    const before = availableIn(con, person, r.start, r.end);
    con.query("DELETE FROM ooo WHERE id=?").run(r.id);
    logTeamChange(con, me, "ooo", r.id, person.team_id, oooRec(con, r, person), null, ts);
    return [{ deleted: r.id, capacity: capacityMoved(con, person, r.start, r.end, before) }, 200];
  }
  const f = fields(con, b, r);
  if (Array.isArray(f)) return f;
  const lo = f.start < r.start ? f.start : r.start, hi = f.end > r.end ? f.end : r.end, before = availableIn(con, person, lo, hi);
  const was = daysOf(con, r), days = JSON.stringify(f.days);
  if (f.start !== r.start || f.end !== r.end || f.note !== r.note || days !== JSON.stringify(was)) {
    // Only Holiday days the entry didn't have already can run out the allowance.
    const had = new Set(was.filter(d => d.type === "holiday").map(d => d.day));
    const clash = overlap(con, person.id, f.start, f.end, r.id) ?? (f.days.some(d => d.type === "holiday" && !had.has(d.day)) ? overAllowance(con, person, f.days, r.id) : null);
    if (clash) return clash;
    con.query('UPDATE ooo SET start=?, "end"=?, note=?, days=?, updated=?, rev=rev+1 WHERE id=?').run(f.start, f.end, f.note, days, ts, r.id);
    logTeamChange(con, me, "ooo", r.id, person.team_id, oooRec(con, r, person), oooRec(con, oooById(con, r.id)!, person), ts);
  }
  return [{ ...oooJson(con, oooById(con, r.id)!), capacity: capacityMoved(con, person, lo, hi, before) }, 200];
}
