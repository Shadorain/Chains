// Daily copies of planner.db in <data>/backups, newest N kept.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CFG } from "./config";
import { db, privateFile } from "./db";
import { today as localToday } from "../shared/dates";

const BACKUP_RE = /^planner-\p{Nd}{4}-\p{Nd}{2}-\p{Nd}{2}\.db\n?$/u;

/** Copy planner.db to backups/planner-YYYY-MM-DD.db unless today's exists, then keep the newest N. */
function backupNow(today?: string): string | null {
  const keep = CFG.backups;
  if (keep <= 0) return null;
  const folder = join(CFG.data, "backups");
  mkdirSync(folder, { recursive: true });
  const path = join(folder, `planner-${today ?? localToday()}.db`);
  if (!existsSync(path)) {
    const tmp = path + ".part";
    // VACUUM INTO needs a new file; a .part left by a crash is overwritten, as sqlite3's backup() did.
    rmSync(tmp, { force: true });
    db().run("VACUUM INTO ?", [tmp]);
    renameSync(tmp, path);
  }
  // The date in the name sorts lexically, so the newest come first.
  const names = readdirSync(folder).filter(n => BACKUP_RE.test(n)).sort().reverse();
  for (const n of names.slice(keep)) rmSync(join(folder, n));
  for (const n of names.slice(0, keep)) privateFile(join(folder, n));
  return path;
}

export function backupSafely(): void {
  try {
    backupNow();
  } catch (e) { // a failed backup must never stop the server
    process.stderr.write(`backup failed: ${String(e)}\n`);
  }
}

export function backupLoop(): void {
  setInterval(backupSafely, 3600 * 1000);
}
