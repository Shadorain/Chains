// Team-wide holidays (#104): the 11 US federal holidays on their observed dates come from shared/dates.ts, which the
// page uses too, so both always agree. Only an admin's changes are stored: an observed date turned off, or an extra
// day off with a name. They apply to everyone. Shared team data (#135): each row has a rev and every change is logged.
import type { Database } from "bun:sqlite";
import { dayNum, holidayDates, holidays, observed, type Holiday, type HolidayOverrides } from "../shared/dates";
import { can, type Person } from "./access";
import { logTeamChange } from "./changes";
import { stale } from "./people";
import { head, now, strip, type Dict } from "./compat";
import { err, type Reply } from "./routes";

export const HOLIDAYS_SCHEMA = `
CREATE TABLE IF NOT EXISTS holiday_overrides(
  id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK(kind IN ('off', 'add')), created_by INTEGER, created REAL NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1, UNIQUE(date, kind));
CREATE TABLE IF NOT EXISTS holiday_worked(
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE, day TEXT NOT NULL, by INTEGER, ts REAL NOT NULL,
  PRIMARY KEY(person_id, day));
`;

interface OverrideRow { id: number; date: string; name: string; kind: "off" | "add"; created_by: number | null; created: number; rev: number }

const overrideJson = (r: OverrideRow): Dict => ({ id: r.id, date: r.date, name: r.name, kind: r.kind, rev: r.rev });

/** The admins' changes touching `from` to `to`, in the shape shared/dates.ts takes. */
export function overrides(con: Database, from: string, to: string): HolidayOverrides {
  const rows = con.query("SELECT * FROM holiday_overrides WHERE date>=? AND date<=? ORDER BY date").all(from, to) as OverrideRow[];
  return { off: rows.filter(r => r.kind === "off").map(r => r.date), add: rows.filter(r => r.kind === "add").map(r => ({ date: r.date, name: r.name })) };
}

/** The team's holiday dates from `from` to `to`: the observed federal ones and the admins' changes. For working days. */
export const teamHolidays = (con: Database, from: string, to: string): Set<string> => holidayDates(from, to, overrides(con, from, to));

/** The federal holidays in `year` the admins haven't turned off: each one is in everyone's Holiday bank (#208). */
export function federal(con: Database, year: number): Holiday[] {
  const off = new Set(overrides(con, `${year}-01-01`, `${year}-12-31`).off);
  return observed(year).filter(h => !off.has(h.date));
}

/** The federal holidays `person` worked from `from` to `to` (#208): working days for them, back in their bank. A row
 * for a date that is no longer a federal holiday (an admin turned it off) means nothing. */
export function workedDays(con: Database, person: number, from: string, to: string): Set<string> {
  const rows = con.query("SELECT day FROM holiday_worked WHERE person_id=? AND day>=? AND day<=?").all(person, from, to) as { day: string }[];
  if (!rows.length) return new Set();
  const fed = new Set<string>();
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) for (const h of federal(con, y)) fed.add(h.date);
  return new Set(rows.map(r => r.day).filter(d => fed.has(d)));
}

/** `person`'s days off for everyone from `from` to `to`: the team's holidays less the federal ones they worked. */
export function personHolidays(con: Database, person: number, from: string, to: string): Set<string> {
  const hol = teamHolidays(con, from, to), worked = workedDays(con, person, from, to);
  for (const d of worked) hol.delete(d);
  return hol;
}

/** /api/holidays. null for any other path. */
export function routeHolidays(method: string, p: string[], q: Map<string, string>, b: Dict, con: Database, me: Person | null): Reply | null {
  if (p[0] !== "holidays") return null;
  if (!me) return err(404, "Holidays need a sign-in proxy (--trust-user-header)");
  if (p.length === 1 && method === "GET") {
    const y = q.get("year") ?? "", year = Number(y);
    if (!/^\d{4}$/.test(y) || year < 1900 || year > 2200) return err(400, "year must be a year, 1900 to 2200");
    const rows = con.query("SELECT * FROM holiday_overrides WHERE date LIKE ? ORDER BY date").all(`${year}-%`) as OverrideRow[];
    const off = new Map(rows.filter(r => r.kind === "off").map(r => [r.date, r]));
    return [{
      year,
      holidays: holidays(year, overrides(con, `${year}-01-01`, `${year}-12-31`)),
      federal: observed(year).map(h => ({ ...h, off: off.get(h.date)?.id ?? null })),
      overrides: rows.map(overrideJson),
      can_edit: can(me, "admin", { team_id: null }),
    }, 200];
  }
  if (!can(me, "admin", { team_id: null })) return err(403, "Only an admin can change holidays");
  if (p.length === 1 && method === "POST") {
    const date = typeof b.date === "string" && dayNum(b.date) !== null ? b.date : null;
    if (!date) return err(400, "date must be a date, YYYY-MM-DD");
    const fed: Holiday | undefined = observed(+date.slice(0, 4)).find(h => h.date === date);
    let name: string;
    if (b.kind === "off") {
      if (!fed) return err(400, "That day is not a federal holiday");
      name = fed.name;
    } else if (b.kind === "add") {
      if (typeof b.name !== "string" || !strip(b.name)) return err(400, "A day off needs a name");
      if (fed) return err(400, `That day is already a holiday: ${fed.name}`);
      name = head(strip(b.name), 80);
    } else {
      return err(400, "kind must be off or add");
    }
    if (con.query("SELECT 1 FROM holiday_overrides WHERE date=? AND kind=?").get(date, b.kind)) {
      return err(400, b.kind === "off" ? "That holiday is already off" : "That day is already a day off");
    }
    const ts = now();
    const id = Number(con.query("INSERT INTO holiday_overrides(date, name, kind, created_by, created) VALUES (?, ?, ?, ?, ?)").run(date, name, b.kind, me.id, ts).lastInsertRowid);
    const r = con.query("SELECT * FROM holiday_overrides WHERE id=?").get(id) as OverrideRow;
    logTeamChange(con, me, "holiday", id, null, null, overrideJson(r), ts);
    return [overrideJson(r), 201];
  }
  if (p.length === 2 && method === "DELETE") {
    const id = Number(p[1]);
    const r = Number.isInteger(id) ? con.query("SELECT * FROM holiday_overrides WHERE id=?").get(id) as OverrideRow | null : null;
    if (!r) return err(404, "Holiday change not found");
    const conflict = stale(con, b, "holiday", r.rev, r.id, () => overrideJson(r));
    if (conflict) return conflict;
    con.query("DELETE FROM holiday_overrides WHERE id=?").run(r.id);
    logTeamChange(con, me, "holiday", r.id, null, overrideJson(r), null, now());
    return [{ deleted: r.id }, 200];
  }
  return err(404, "Unknown endpoint");
}
