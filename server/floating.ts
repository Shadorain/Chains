// Floating holidays (#149): a number of days off each person gets per calendar year, use it or lose it. An admin sets
// everyone's allowance (stored in team_settings; 0, the default, keeps the feature hidden) and a team's PM or an admin
// may give one person a different number (people.floating_allowance; null means the default). A day is marked as an OOO
// entry of kind "floating"; only its working days count (weekends and the team's holidays never do), counted in the
// year they fall in, and the server refuses an entry that would use more than is left. The balance starts again on
// 1 January: nothing carries over. Shared team data (#135): changes are logged and live.
import type { Database } from "bun:sqlite";
import { today, workdays } from "../shared/dates";
import { can, type Person } from "./access";
import { logTeamChange } from "./changes";
import { CFG } from "./config";
import { teamHolidays } from "./holidays";
import { display, personById } from "./people";
import { now, type Dict } from "./py";
import type { Reply } from "./routes";

/** Server-wide settings shared by every team, one row per key. */
export const SETTINGS_SCHEMA = `
CREATE TABLE IF NOT EXISTS team_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1);
`;

/** The most floating holidays anyone can be given in a year. */
const MAX = 50;
const DEFAULT_KEY = "floating_default";

const err = (code: number, msg: string): Reply => [{ error: msg }, code];
const days = (n: number) => `${n} floating ${n === 1 ? "holiday" : "holidays"}`;

/** The allowance everyone gets per year, unless their own is set; 0 when no admin has set one. */
export function defaultAllowance(con: Database): number {
  const r = con.query("SELECT value FROM team_settings WHERE key=?").get(DEFAULT_KEY) as { value: string } | null;
  return r ? Number(r.value) || 0 : 0;
}

/** Set everyone's allowance (an admin's change, or a restore). Returns whether it changed. */
export function setDefaultAllowance(con: Database, me: Person, n: number, ts: number): boolean {
  const was = defaultAllowance(con);
  if (was === n) return false;
  con.query("INSERT INTO team_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, rev=rev+1").run(DEFAULT_KEY, String(n));
  logTeamChange(con, me, "floating", "default", null, { allowance: was }, { allowance: n }, ts);
  return true;
}

/** Is the feature on anywhere: a default above 0, or anyone given their own allowance? */
export const floatingOn = (con: Database) => defaultAllowance(con) > 0 || !!con.query("SELECT 1 FROM people WHERE floating_allowance > 0 LIMIT 1").get();

const allowanceOf = (con: Database, p: Person) => p.floating_allowance ?? defaultAllowance(con);

/** Floating days `person` has used in `year`: the working days of their floating entries that fall in it, leaving out
 * the entry `skip` (one being changed). */
function usedIn(con: Database, person: number, year: number, skip = 0): number {
  const a = `${year}-01-01`, z = `${year}-12-31`, hol = teamHolidays(con, a, z);
  const list = con.query(`SELECT start, "end" FROM ooo WHERE person_id=? AND kind='floating' AND start<=? AND "end">=? AND id!=?`).all(person, z, a, skip) as { start: string; end: string }[];
  return list.reduce((n, o) => n + workdays(o.start < a ? a : o.start, o.end > z ? z : o.end, hol), 0);
}

export interface Balance { person_id: number; name: string; allowance: number; used: number; left: number; own: boolean }

/** A person's floating holidays in `year`: allowance, used and left (never below 0); own: their own allowance is set. */
export function balance(con: Database, p: Person, year: number): Balance {
  const allowance = allowanceOf(con, p), used = usedIn(con, p.id, year);
  return { person_id: p.id, name: display(p), allowance, used, left: Math.max(0, allowance - used), own: p.floating_allowance !== null };
}

/** 400 when marking `start`–`end` as floating would use more than `p` has left in a year it touches. `skip`: the entry
 * being changed, whose days are given back first. */
export function overAllowance(con: Database, p: Person, start: string, end: string, skip: number): Reply | null {
  const hol = teamHolidays(con, start, end), allowance = allowanceOf(con, p);
  for (let y = +start.slice(0, 4); y <= +end.slice(0, 4); y++) {
    const a = `${y}-01-01`, z = `${y}-12-31`, need = workdays(start < a ? a : start, end > z ? z : end, hol);
    if (!need) continue;
    if (allowance === 0) return err(400, `${display(p)} has no floating holidays in ${y}`);
    const left = Math.max(0, allowance - usedIn(con, p.id, y, skip));
    if (need > left) return err(400, `That would use ${days(need)} in ${y}, but ${display(p)} has ${left} of ${allowance} left`);
  }
  return null;
}

/** /api/floating: PUT /api/floating/default {allowance} (admins), PUT /api/floating/people/{id} {allowance or null}
 * (the person's PM or an admin; null goes back to the default). null for any other path. */
export function routeFloating(method: string, p: string[], b: Dict, con: Database, me: Person | null): Reply | null {
  if (p[0] !== "floating") return null;
  if (!me) return err(404, "Floating holidays need a sign-in proxy (--trust-user-header)");
  if (method !== "PUT") return err(404, "Unknown endpoint");
  const n = b.allowance;
  const bad = () => err(400, `allowance must be a whole number from 0 to ${MAX}`);
  const ts = now();
  if (p.length === 2 && p[1] === "default") {
    if (!can(me, "admin", { team_id: null })) return err(403, "Only an admin can set everyone's floating holidays");
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > MAX) return bad();
    setDefaultAllowance(con, me, n, ts);
    return [{ allowance: n }, 200];
  }
  if (p.length === 3 && p[1] === "people") {
    const person = Number.isInteger(Number(p[2])) ? personById(con, Number(p[2])) : null;
    if (!person) return err(404, "Person not found");
    if (!can(me, "team", { team_id: person.team_id })) return err(403, "Only an admin or the person's PM can change their floating holidays");
    // As for People & teams: only an admin changes an admin.
    if (person.role === "admin" && me.role !== "admin") return err(403, "Only an admin can change an admin's floating holidays");
    if (n !== null && (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > MAX)) return bad();
    if (n !== person.floating_allowance) {
      con.query("UPDATE people SET floating_allowance=?, rev=rev+1 WHERE id=?").run(n, person.id);
      logTeamChange(con, me, "floating", person.id, person.team_id, { name: display(person), person_id: person.id, team_id: person.team_id, allowance: person.floating_allowance },
        { name: display(person), person_id: person.id, team_id: person.team_id, allowance: n }, ts);
    }
    return [balance(con, personById(con, person.id)!, +today(CFG.timezone).slice(0, 4)), 200];
  }
  return err(404, "Unknown endpoint");
}
