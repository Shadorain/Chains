// People and teams (#102): who is signed in, which team they are in and their role. Only used behind a sign-in proxy
// (--trust-user-header) or demo sign-in; without one the tables stay empty and the endpoints answer 404. They are the
// first shared team data (#135): each row has a rev, a stale update gets 409 with the current row, and every change
// is logged in team_changes in the request's transaction.
import type { Database } from "bun:sqlite";
import { can, canSetPlanTeam, isListedAdmin, ROLES, type Person, type Role } from "./access";
import { lastChangedBy, logTeamChange, routeChanges } from "./changes";
import { modulesJson } from "./modules";
import { CFG } from "./config";
import { head, lower, now, strip, type Dict } from "./compat";
import { err, type Reply } from "./routes";

// ids are AUTOINCREMENT so a deleted team's id is never reused; ext_id matches a tracker's user or team later.
export const PEOPLE_SCHEMA = `
CREATE TABLE IF NOT EXISTS teams(
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE COLLATE NOCASE, created REAL NOT NULL, ext_id TEXT);
CREATE TABLE IF NOT EXISTS people(
  id INTEGER PRIMARY KEY AUTOINCREMENT, login TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL DEFAULT '',
  team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL, role TEXT NOT NULL DEFAULT 'member', created REAL NOT NULL,
  ext_id TEXT);
`;

interface TeamRow { id: number; name: string; created: number; ext_id: string | null; rev: number }


/** The name shown for a person: the one set in People & teams, else --users', else the proxy's (--name-header), else
 * the sign-in id. */
export const display = (p: Person) => p.name || CFG.users.get(lower(p.login)) || p.proxy_name || p.login;
/** SQL ordering people by name, roughly as shown (--users isn't in the database). */
export const BY_NAME = "COALESCE(NULLIF(name,''), NULLIF(proxy_name,''), login) COLLATE NOCASE";

export const personById = (con: Database, id: number) => con.query("SELECT * FROM people WHERE id=?").get(id) as Person | null;
const teamById = (con: Database, id: number) => con.query("SELECT * FROM teams WHERE id=?").get(id) as TeamRow | null;

// What the change log keeps of each record: enough to say what changed, with the name as it was shown then.
const personRec = (p: Person): Dict => ({ id: p.id, login: p.login, name: display(p), team_id: p.team_id, role: p.role, rev: p.rev });
const teamRec = (t: TeamRow): Dict => ({ id: t.id, name: t.name, rev: t.rev });

/** The person behind a sign-in id, added with no team on their first request. --admins are made admins here, and the
 * name from --name-header is kept when it changed; it shows while nobody has set one in People & teams. */
export function signIn(con: Database, login: string, proxyName = ""): Person {
  const role: Role = isListedAdmin(login) ? "admin" : "member";
  const ts = now();
  const added = con.query("INSERT INTO people(login, role, created, proxy_name) VALUES (?, ?, ?, ?) ON CONFLICT(login) DO NOTHING")
    .run(login, role, ts, proxyName).changes;
  const p = con.query("SELECT * FROM people WHERE login=?").get(login) as Person;
  if (added) logTeamChange(con, p, "person", p.id, null, null, personRec(p), ts);
  if (proxyName && proxyName !== p.proxy_name) {
    const before = personRec(p);
    con.query("UPDATE people SET proxy_name=?, rev=rev+1 WHERE id=?").run(proxyName, p.id);
    Object.assign(p, { proxy_name: proxyName, rev: p.rev + 1 });
    // Logged only when the name shown changes, not while a name set in People & teams hides it.
    if (display(p) !== before.name) logTeamChange(con, null, "person", p.id, p.team_id, before, personRec(p), ts);
  }
  if (role === "admin" && p.role !== "admin") {
    const before = personRec(p);
    con.query("UPDATE people SET role='admin', rev=rev+1 WHERE id=?").run(p.id);
    Object.assign(p, { role: "admin", rev: p.rev + 1 });
    logTeamChange(con, null, "person", p.id, p.team_id, before, personRec(p), ts);
  }
  return p;
}

/** 409 with the record as it is now, when the body's rev is not the stored one. A body without rev is not checked. */
export function stale(con: Database, b: Dict, kind: string, rev: number, id: number | string, current: () => Dict): Reply | null {
  if (!Object.hasOwn(b, "rev")) return null;
  if (typeof b.rev !== "number" || !Number.isInteger(b.rev)) return err(400, "rev must be a whole number");
  if (b.rev === rev) return null;
  const by = lastChangedBy(con, kind, id, pid => { const x = personById(con, pid); return x ? display(x) : "someone"; });
  return [{ error: "conflict", rev, updated_by: by, current: current() }, 409];
}

// What `me` may change on a person: their display name, team and role. Admins can only be changed by an admin.
function personCan(me: Person, p: Person): string[] {
  if (p.role === "admin" && me.role !== "admin") return [];
  const out: string[] = [];
  // Someone with no team can be added by any PM, to the PM's own team (and named while at it).
  const teamOk = p.team_id === null ? me.role === "admin" || (me.role === "pm" && me.team_id !== null) : can(me, "team", { team_id: p.team_id });
  if (teamOk || can(me, "self", { team_id: p.team_id, person_id: p.id })) out.push("name");
  if (teamOk) out.push("team");
  if (!isListedAdmin(p.login) && (me.role === "admin" || (p.team_id !== null && can(me, "team", { team_id: p.team_id })))) out.push("role");
  return out;
}

function personJson(me: Person, p: Person): Dict {
  return { id: p.id, login: p.login, name: display(p), team_id: p.team_id, role: p.role, ext_id: p.ext_id, created: p.created, rev: p.rev, can: personCan(me, p) };
}

function teamJson(con: Database, me: Person, t: TeamRow): Dict {
  const size = (con.query("SELECT COUNT(*) n FROM people WHERE team_id=?").get(t.id) as { n: number }).n;
  const c: string[] = [];
  if (can(me, "team", { team_id: t.id })) c.push("rename");
  if (can(me, "admin", { team_id: t.id })) c.push("delete");
  return { id: t.id, name: t.name, size, ext_id: t.ext_id, created: t.created, rev: t.rev, can: c };
}

/** A team or person name from the body: text, trimmed, at most 80 characters. */
function nameArg(v: unknown, what: string, blank: boolean): string | Reply {
  if (typeof v !== "string") return err(400, `${what} must be text`);
  const s = head(strip(v), 80);
  if (!s && !blank) return err(400, `${what} can't be blank`);
  return s;
}

const NOT_ALLOWED = "Only an admin or the team's PM can do that";

/** The team id from the body: null, or a team that exists. */
function teamArg(con: Database, v: unknown): number | null | Reply {
  if (v === null) return null;
  if (typeof v !== "number" || !Number.isInteger(v)) return err(400, "team_id must be a team id or null");
  return teamById(con, v) ? v : err(404, "Team not found");
}

/** Set a plan's optional team (PATCH /api/plans/<id> {"team": id or null}), now `from`. Returns an error reply or the
 * team's name. */
export function planTeamArg(con: Database, v: unknown, me: Person | null, from: number | null): { team: number | null; name: string } | Reply {
  if (!CFG.user_header || !me) return err(400, "Plan teams need a sign-in proxy (--trust-user-header)");
  const t = teamArg(con, v);
  if (Array.isArray(t)) return t;
  if (t !== from && !canSetPlanTeam(me, from, t)) return err(403, "Only an admin, or the PM of both teams, can move a plan to another team");
  return { team: t, name: t === null ? "" : teamById(con, t)!.name };
}

/** /api/me, /api/people, /api/teams and the change log under /api/team. null for any other path. */
export function routePeople(method: string, p: string[], q: Map<string, string>, b: Dict, con: Database, me: Person | null): Reply | null {
  if (!["me", "people", "teams", "team"].includes(p[0] ?? "")) return null;
  if (p[0] === "me" && p.length === 1 && method === "GET") {
    if (!me) return [{ signin: false, person: null, team: null }, 200];
    const t = me.team_id === null ? null : teamById(con, me.team_id);
    return [{ signin: true, person: personJson(me, me), team: t && teamJson(con, me, t), can_create_team: me.role === "admin", modules: modulesJson(con) }, 200];
  }
  if (!me) return err(404, "People and teams need a sign-in proxy (--trust-user-header)");
  const changes = routeChanges(method, p, q, con, me, pid => { const x = personById(con, pid); return x ? display(x) : "someone"; });
  if (changes) return changes;
  if (p[0] === "people" && p.length === 1 && method === "GET") {
    const rows = con.query(`SELECT * FROM people ORDER BY ${BY_NAME}`).all() as Person[];
    return [rows.map(x => personJson(me, x)), 200];
  }
  if (p[0] === "teams" && p.length === 1 && method === "GET") {
    const rows = con.query("SELECT * FROM teams ORDER BY name COLLATE NOCASE").all() as TeamRow[];
    return [rows.map(t => teamJson(con, me, t)), 200];
  }
  if (p[0] === "teams" && p.length === 1 && method === "POST") {
    if (!can(me, "admin", { team_id: null })) return err(403, "Only an admin can add a team");
    const name = nameArg(b.name, "Team name", false);
    if (typeof name !== "string") return name;
    if (con.query("SELECT 1 FROM teams WHERE name=?").get(name)) return err(400, "A team with that name already exists");
    const ts = now();
    const id = Number(con.query("INSERT INTO teams(name, created, ext_id) VALUES (?, ?, ?)").run(name, ts, null).lastInsertRowid);
    const t = teamById(con, id)!;
    logTeamChange(con, me, "team", id, id, null, teamRec(t), ts);
    return [teamJson(con, me, t), 201];
  }
  if (p.length !== 2) return err(404, "Unknown endpoint");
  const id = Number(p[1]);
  if (p[0] === "teams") {
    const t = Number.isInteger(id) ? teamById(con, id) : null;
    if (!t) return err(404, "Team not found");
    if (method === "PATCH") {
      if (!can(me, "team", { team_id: t.id })) return err(403, NOT_ALLOWED);
      const conflict = stale(con, b, "team", t.rev, t.id, () => teamJson(con, me, t));
      if (conflict) return conflict;
      if (Object.hasOwn(b, "name")) {
        const name = nameArg(b.name, "Team name", false);
        if (typeof name !== "string") return name;
        if (con.query("SELECT 1 FROM teams WHERE name=? AND id!=?").get(name, t.id)) return err(400, "A team with that name already exists");
        if (name !== t.name) {
          con.query("UPDATE teams SET name=?, rev=rev+1 WHERE id=?").run(name, t.id);
          logTeamChange(con, me, "team", t.id, t.id, teamRec(t), teamRec(teamById(con, t.id)!), now());
        }
      }
      return [teamJson(con, me, teamById(con, t.id)!), 200];
    }
    if (method === "DELETE") {
      if (!can(me, "admin", { team_id: t.id })) return err(403, "Only an admin can delete a team");
      const conflict = stale(con, b, "team", t.rev, t.id, () => teamJson(con, me, t));
      if (conflict) return conflict;
      // Its people are left with no team, each logged as a change of their own; its plans too (ON DELETE SET NULL).
      const ts = now();
      for (const x of con.query("SELECT * FROM people WHERE team_id=?").all(t.id) as Person[]) {
        con.query("UPDATE people SET team_id=NULL, rev=rev+1 WHERE id=?").run(x.id);
        logTeamChange(con, me, "person", x.id, t.id, personRec(x), personRec(personById(con, x.id)!), ts);
      }
      con.query("DELETE FROM teams WHERE id=?").run(t.id);
      logTeamChange(con, me, "team", t.id, t.id, teamRec(t), null, ts);
      return [{ deleted: t.id }, 200];
    }
  }
  if (p[0] === "people" && method === "PATCH") {
    const x = Number.isInteger(id) ? personById(con, id) : null;
    if (!x) return err(404, "Person not found");
    // Permission first, then the revision: someone who may not change this gets 403, never someone else's record.
    const allowed = personCan(me, x);
    if (!allowed.length) return err(403, NOT_ALLOWED);
    const set: Dict = {};
    if (Object.hasOwn(b, "name")) {
      if (!allowed.includes("name")) return err(403, "Only an admin, the team's PM or the person themselves can change a name");
      const name = nameArg(b.name, "Name", true);
      if (typeof name !== "string") return name;
      set.name = name;
    }
    if (Object.hasOwn(b, "team_id")) {
      const team = teamArg(con, b.team_id);
      if (Array.isArray(team)) return team;
      // Moving someone needs the say of both teams: the one they leave and the one they join.
      if (team !== x.team_id && (!allowed.includes("team") || (team !== null && !can(me, "team", { team_id: team })))) return err(403, NOT_ALLOWED);
      set.team_id = team;
    }
    if (Object.hasOwn(b, "role")) {
      const role = b.role as Role;
      if (!ROLES.includes(role)) return err(400, "role must be admin, pm or member");
      if (isListedAdmin(x.login) && role !== "admin") return err(400, "This person is an admin from --admins; take them off that list first");
      if (role !== x.role && (!allowed.includes("role") || (role === "admin" && me.role !== "admin"))) {
        return err(403, role === "admin" ? "Only an admin can make someone an admin" : NOT_ALLOWED);
      }
      set.role = role;
    }
    const conflict = stale(con, b, "person", x.rev, x.id, () => personJson(me, x));
    if (conflict) return conflict;
    const keys = Object.keys(set).filter(k => set[k] !== x[k as keyof Person]);
    if (keys.length) {
      con.query(`UPDATE people SET ${keys.map(k => k + "=?").join(",")}, rev=rev+1 WHERE id=?`).run(...keys.map(k => set[k] as string | number | null), x.id);
      const moved = personById(con, x.id)!;
      logTeamChange(con, me, "person", x.id, moved.team_id ?? x.team_id, personRec(x), personRec(moved), now());
    }
    const after = personById(con, x.id)!;
    // Their own changes take effect for the rest of this request too.
    return [personJson(after.id === me.id ? after : me, after), 200];
  }
  return err(404, "Unknown endpoint");
}
