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
  /** Settings an admin switches within the module, each on unless switched off. */
  options: { id: string; name: string }[];
}

export const MODULES: Module[] = [
  { id: "calendar", name: "Calendar", description: "OOO, holidays, sprints and capacity, velocity and floating holidays.",
    paths: ["ooo", "holidays", "sprints", "capacity", "velocity", "floating", "timeoff"],
    kinds: ["ooo", "holiday", "sprint", "capacity", "capacity_ack", "floating", "holiday_worked", "pto", "pto_settings"],
    options: [{ id: "owner_out", name: "Flag tasks whose owner is out" }] },
];

const key = (id: string) => "module." + id;
const put = (con: Database, k: string, on: boolean) =>
  con.query("INSERT INTO team_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, rev=rev+1").run(key(k), on ? "on" : "off");

/** Was the module turned off in Settings? (Not the lock.) */
const switchedOff = (con: Database, id: string) =>
  (con.query("SELECT value FROM team_settings WHERE key=?").get(key(id)) as { value: string } | null)?.value === "off";

/** Is option `opt` of module `id` on? Off with its module. */
export const optionOn = (con: Database, id: string, opt: string) => moduleOn(con, id) && !switchedOff(con, `${id}.${opt}`);

export const moduleOn = (con: Database, id: string) => !CFG.modules_off.has(id) && !switchedOff(con, id);

/** The module that owns /api/<first>, when it is off; null when it's on or no module owns the path. */
export const offPath = (con: Database, first: string | undefined) =>
  MODULES.find(m => m.paths.includes(first ?? "") && !moduleOn(con, m.id)) ?? null;

/** The team_changes kinds of every module that is off, which the live-update feed leaves out. */
export const offKinds = (con: Database) => new Set(MODULES.filter(m => !moduleOn(con, m.id)).flatMap(m => m.kinds));

/** Every module as the page shows it. on: in use now; locked: --modules-off, so Settings can't turn it on. */
export const modulesJson = (con: Database) => MODULES.map(m => ({
  id: m.id, name: m.name, description: m.description, on: moduleOn(con, m.id), locked: CFG.modules_off.has(m.id),
  options: m.options.map(o => ({ id: o.id, name: o.name, on: !switchedOff(con, `${m.id}.${o.id}`) })),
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
  if (Object.hasOwn(b, "options")) return setOptions(con, me, m, b.options);
  if (typeof b.on !== "boolean") return err(400, "on must be true or false");
  if (CFG.modules_off.has(m.id)) return err(409, `${m.name} is turned off on this server`);
  const was = !switchedOff(con, m.id);
  if (was !== b.on) {
    put(con, m.id, b.on);
    logTeamChange(con, me, "module", m.id, null, { name: m.name, on: was }, { name: m.name, on: b.on }, now());
  }
  return [modulesJson(con).find(x => x.id === m.id), 200];
}

/** PATCH /api/modules/<id> {"options": {"<option>": bool}}: an admin switches a module's options (#200). Works while the
 * module is off, so it is set before turning it on. */
function setOptions(con: Database, me: Person, m: Module, o: unknown): Reply {
  if (!o || typeof o !== "object" || Array.isArray(o)) return err(400, "options must be an object");
  const set = Object.entries(o as Dict);
  for (const [k, v] of set) {
    if (!m.options.some(x => x.id === k)) return err(400, `${m.name} has no option ${k}`);
    if (typeof v !== "boolean") return err(400, `${k} must be true or false`);
  }
  for (const [k, v] of set) {
    const opt = m.options.find(x => x.id === k)!, was = !switchedOff(con, `${m.id}.${k}`);
    if (was === v) continue;
    put(con, `${m.id}.${k}`, v as boolean);
    logTeamChange(con, me, "module_option", `${m.id}.${k}`, null, { name: opt.name, module: m.name, on: was }, { name: opt.name, module: m.name, on: v }, now());
  }
  return [modulesJson(con).find(x => x.id === m.id), 200];
}
