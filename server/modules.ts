// Modules (#181): team tools a server can do without. Each is on unless an admin turned it off in Settings (a row in
// team_settings, so turning it back on finds its data as it was) or the operator locked it off with --modules-off.
// While a module is off its API answers as if it weren't there and its changes leave the live-update feed; its data
// stays, and an admin's backup still includes it. A new module is one entry in MODULES.
import type { Database } from "bun:sqlite";
import { logTeamChange } from "./changes";
import { now, type Dict } from "./compat";
import { CFG } from "./config";
import type { Person } from "./access";
import { err, type Reply } from "./routes";

interface Module {
  id: string;
  name: string;
  description: string;
  /** The first segment of every /api path the module owns. */
  paths: string[];
  /** The team_changes kinds its records log. */
  kinds: string[];
}

export const MODULES: Module[] = [
  { id: "calendar", name: "Calendar", description: "OOO, holidays, sprints and capacity, velocity and floating holidays.",
    paths: ["ooo", "holidays", "sprints", "capacity", "velocity", "floating", "timeoff"],
    kinds: ["ooo", "holiday", "sprint", "capacity", "capacity_ack", "cadence", "floating", "holiday_worked", "pto", "pto_settings"] },
];

const key = (id: string) => "module." + id;

/** Was the module turned off in Settings? (Not the lock.) */
const switchedOff = (con: Database, id: string) =>
  (con.query("SELECT value FROM team_settings WHERE key=?").get(key(id)) as { value: string } | null)?.value === "off";

export const moduleOn = (con: Database, id: string) => !CFG.modules_off.has(id) && !switchedOff(con, id);

/** The module that owns /api/<first>, when it is off; null when it's on or no module owns the path. */
export const offPath = (con: Database, first: string | undefined) =>
  MODULES.find(m => m.paths.includes(first ?? "") && !moduleOn(con, m.id)) ?? null;

/** The team_changes kinds of every module that is off, which the live-update feed leaves out. */
export const offKinds = (con: Database) => new Set(MODULES.filter(m => !moduleOn(con, m.id)).flatMap(m => m.kinds));

/** Every module as the page shows it. on: in use now; locked: --modules-off, so Settings can't turn it on. */
export const modulesJson = (con: Database) => MODULES.map(m => ({
  id: m.id, name: m.name, description: m.description, on: moduleOn(con, m.id), locked: CFG.modules_off.has(m.id),
}));

/** PATCH /api/modules/<id> {"on": bool}: an admin turns a module on or off. null for any other path. */
export function routeModules(method: string, p: string[], b: Dict, con: Database, me: Person | null): Reply | null {
  if (p[0] !== "modules") return null;
  if (!me) return err(404, "Modules need a sign-in proxy (--trust-user-header)");
  if (p.length === 1 && method === "GET") return [modulesJson(con), 200];
  if (p.length !== 2 || method !== "PATCH") return null;
  const m = MODULES.find(x => x.id === p[1]);
  if (!m) return err(404, "Module not found");
  if (me.role !== "admin") return err(403, "Only an admin can turn modules on or off");
  if (typeof b.on !== "boolean") return err(400, "on must be true or false");
  if (CFG.modules_off.has(m.id)) return err(409, `${m.name} is turned off on this server`);
  const was = !switchedOff(con, m.id);
  if (was !== b.on) {
    con.query("INSERT INTO team_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, rev=rev+1")
      .run(key(m.id), b.on ? "on" : "off");
    logTeamChange(con, me, "module", m.id, null, { name: m.name, on: was }, { name: m.name, on: b.on }, now());
  }
  return [modulesJson(con).find(x => x.id === m.id), 200];
}
