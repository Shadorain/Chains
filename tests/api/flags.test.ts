// SeparateServerTest: cases that need their own server flags, each with its own data folder, so they run concurrently.
// SignInHeaderTest: one server behind a sign-in proxy (--trust-user-header).
import { Database } from "bun:sqlite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { api, dumps, freePort, http, inOrder, plan, rawExchange, removeDir, request, runServer, startServer, stopServer, tempDir, today, type Json, type Server } from "./helpers";

/** A test with its own throwaway data folder, removed afterwards. */
function withTmp(fn: (tmp: string) => Promise<void>): () => Promise<void> {
  return async () => {
    const tmp = tempDir();
    try {
      await fn(tmp);
    } finally {
      removeDir(tmp);
    }
  };
}

async function status(port: number, method: string, path: string, headers: Record<string, string>): Promise<number> {
  return (await http(port, method, path, { headers, body: method === "POST" ? '{"name":"x"}' : null })).status;
}

describe("SeparateServerTest", () => {
  inOrder({
    test_daily_backup_is_made_and_old_ones_pruned: withTmp(async (tmp) => {
      const folder = join(tmp, "backups");
      mkdirSync(folder);
      for (const day of ["2020-01-01", "2020-01-02", "2020-01-03"]) writeFileSync(join(folder, `planner-${day}.db`), "");
      await stopServer(await startServer(tmp, ["--backups", "2"]));
      const name = `planner-${today()}.db`;
      expect(readdirSync(folder).sort()).toEqual(["planner-2020-01-03.db", name]);
      const con = new Database(join(folder, name));
      try {
        expect(con.query("SELECT count(*) AS n FROM plans").get()).toEqual({ n: 0 });
      } finally {
        con.close();
      }
    }),

    test_backups_off: withTmp(async (tmp) => {
      await stopServer(await startServer(tmp, ["--backups", "0"]));
      expect(existsSync(join(tmp, "backups"))).toBe(false);
    }),

    test_autosaves_merge_only_within_window_from_creation: withTmp(async (tmp) => {
      const srv = await startServer(tmp, ["--coalesce", "1"]);
      try {
        const p = await api(srv.port, "POST", "/api/plans", { name: "C", data: plan() });
        let rev = p.rev;
        for (let i = 0; i < 4; i++) {
          rev = (await api(srv.port, "PUT", "/api/plans/" + p.id, { data: plan(`n${i}`), base_rev: rev })).rev;
          await Bun.sleep(400); // the server's merge window runs on its own wall clock
        }
        const vs = await api(srv.port, "GET", `/api/plans/${p.id}/versions`);
        // Created + at least two autosave versions: a sliding window would merge all four into one.
        expect(vs.length).toBeGreaterThanOrEqual(3);
      } finally {
        await stopServer(srv);
      }
    }),

    test_concurrent_saves_from_two_servers_on_one_folder_conflict: withTmp(async (tmp) => {
      // A lock in one process covers only that process; two servers on the same data folder share SQLite's lock. Every
      // save of a round sends the same base_rev, so exactly one may win and the rest must get the conflict.
      const a = await startServer(tmp);
      const b = await startServer(tmp);
      try {
        const big = plan();
        for (let i = 0; i < 400; i++) big.items.push({ id: `x${i}`, type: "task", parent: "f1", name: `Task ${i}`, deps: [] });
        const p = await api(a.port, "POST", "/api/plans", { name: "Race", data: big });
        let rev: number = p.rev;
        const ports = [a.port, b.port, a.port, b.port];
        for (let rnd = 0; rnd < 15; rnd++) {
          const bodies = ports.map((_, i) => dumps({ data: { ...big, title: `Round ${rnd} by ${i}` }, base_rev: rev }));
          const got = await Promise.all(ports.map((port, i) => http(port, "PUT", "/api/plans/" + p.id,
            { body: bodies[i]!, headers: { "Content-Type": "application/json", "X-User": "Tester" } })));
          expect(got.map((r) => r.status).sort()).toEqual([200, ...ports.slice(1).map(() => 409)]);
          const won = got.find((r) => r.status === 200)!.body;
          expect(won.rev).toBe(rev + 1);
          rev = won.rev;
        }
        const stored = await api(b.port, "GET", "/api/plans/" + p.id);
        expect(stored.rev).toBe(rev);
        const revs: number[] = (await api(b.port, "GET", `/api/plans/${p.id}/changes?limit=5000`)).map((c: Json) => c.rev);
        // every saved rev logged once
        expect([...new Set(revs)].sort((x, y) => x - y)).toEqual(Array.from({ length: rev }, (_, i) => i + 1));
        // one title change per saved rev
        expect(revs.filter((r) => r > 1).length).toBe(rev - 1);
      } finally {
        await stopServer(a);
        await stopServer(b);
      }
    }),

    test_allowed_hosts_for_a_reverse_proxy: withTmp(async (tmp) => {
      const { proc, port } = await startServer(tmp, ["--allowed-hosts", "Planner.corp, other.corp"]);
      try {
        const js = { "Content-Type": "application/json" };
        expect(await status(port, "GET", "/api/health", { Host: "planner.corp" })).toBe(200);
        expect(await status(port, "GET", "/api/health", { Host: "evil.example" })).toBe(403);
        // The proxy forwards Host 127.0.0.1:port but the browser's Origin is the public name.
        expect(await status(port, "POST", "/api/plans", { ...js, Origin: "https://planner.corp" })).toBe(201);
        expect(await status(port, "POST", "/api/plans", { ...js, Origin: "https://evil.example" })).toBe(403);
      } finally {
        await stopServer({ proc, port });
      }
    }),

    test_allowed_hosts_star_turns_host_check_off: withTmp(async (tmp) => {
      const srv = await startServer(tmp, ["--allowed-hosts", "*"]);
      try {
        expect(await status(srv.port, "GET", "/api/health", { Host: "anything.example" })).toBe(200);
        expect(await status(srv.port, "POST", "/api/plans", { "Content-Type": "application/json", Origin: "null" })).toBe(403);
      } finally {
        await stopServer(srv);
      }
    }),

    test_old_database_is_upgraded_and_made_private: withTmp(async (tmp) => {
      const dbPath = join(tmp, "planner.db");
      let con = new Database(dbPath);
      con.exec(`
        CREATE TABLE plans(id TEXT PRIMARY KEY, name TEXT NOT NULL, created REAL, updated REAL, updated_by TEXT,
          rev INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);
        CREATE TABLE versions(id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id TEXT NOT NULL, rev INTEGER, ts REAL,
          user TEXT, note TEXT, nchanges INTEGER DEFAULT 0, data TEXT NOT NULL);
        CREATE TABLE changes(id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id TEXT NOT NULL, rev INTEGER, ts REAL,
          user TEXT, item_id TEXT, item_type TEXT, item_name TEXT, field TEXT, old TEXT, new TEXT);
        CREATE TABLE integrations(id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, can_write INTEGER NOT NULL DEFAULT 0,
          can_create INTEGER NOT NULL DEFAULT 0, interval INTEGER NOT NULL DEFAULT 0, cfg TEXT NOT NULL DEFAULT '{}',
          token TEXT NOT NULL DEFAULT '', updated REAL, updated_by TEXT, tested TEXT);`);
      const now = Date.now() / 1000, blob = dumps(plan());
      con.run("INSERT INTO plans VALUES('p1','Old',?,?,'Tester',1,0,?)", [now, now, blob]);
      con.run("INSERT INTO versions(plan_id,rev,ts,user,note,nchanges,data) VALUES('p1',1,?,'Tester',NULL,0,?)", [now, blob]);
      con.run("INSERT INTO integrations(id,cfg,token) VALUES('jira','{}','old-jira-token')");
      con.close();
      chmodSync(dbPath, 0o644);
      const srv = await startServer(tmp);
      try {
        // The created column is added, and a version from before it merges by its ts.
        await api(srv.port, "PUT", "/api/plans/p1", { data: plan("Edited"), base_rev: 1 });
        con = new Database(dbPath);
        try {
          expect(con.query("SELECT count(*) AS n, max(created) IS NOT NULL AS c FROM versions").get()).toEqual({ n: 1, c: 1 });
          // The token left the database for the owner-only secrets file.
          expect(con.query("SELECT token FROM integrations").get()).toEqual({ token: "" });
        } finally {
          con.close();
        }
        expect(JSON.parse(readFileSync(join(tmp, "secrets.json"), "utf-8")).tokens).toEqual({ jira: "old-jira-token" });
        expect(readFileSync(dbPath).includes(Buffer.from("old-jira-token"))).toBe(false);
        if (process.platform !== "win32") {
          const backup = join(tmp, "backups", `planner-${today()}.db`);
          for (const f of [dbPath, dbPath + "-wal", join(tmp, "secrets.json"), backup]) expect([f, statSync(f).mode & 0o777]).toEqual([f, 0o600]);
        }
      } finally {
        await stopServer(srv);
      }
    }),

    test_bad_sign_in_settings_refuse_to_start: withTmp(async (tmp) => {
      const users = join(tmp, "users.json");
      writeFileSync(users, dumps(["not", "a", "map"]));
      for (const args of [["--trust-user-header", "X-User"], ["--trust-user-header", "Remote User"],
        ["--users", users], ["--trust-user-header", "Remote-User", "--users", users]]) {
        const r = await runServer(["--port", String(freePort()), "--data", tmp, ...args]);
        expect([args, r.code]).not.toEqual([args, 0]);
      }
    }),

    test_timezone_decides_today: withTmp(async (tmp) => {
      const dayIn = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
      // UTC+14 and UTC-11 are 25 hours apart, so their dates always differ.
      for (const [args, env, tz] of [
        [["--timezone", "Pacific/Kiritimati"], {}, "Pacific/Kiritimati"],
        [[], { PLANNER_TZ: "Pacific/Pago_Pago" }, "Pacific/Pago_Pago"],
        [["--timezone", "Pacific/Kiritimati"], { PLANNER_TZ: "Pacific/Pago_Pago" }, "Pacific/Kiritimati"],
        [[], { PLANNER_TZ: "", TZ: "Asia/Tokyo" }, "Asia/Tokyo"], // default: the machine's zone
        [["--timezone", "utc"], {}, "UTC"], // reported by its canonical name
      ] as [string[], Record<string, string>, string][]) {
        const srv = await startServer(join(tmp, tz.replace("/", "-")), args, env);
        try {
          const before = dayIn(tz);
          const [code, h] = await request(srv.port, "GET", "/api/health");
          expect([code, h.timezone]).toEqual([200, tz]);
          expect([before, dayIn(tz)]).toContain(h.today); // a midnight may pass between the two reads
        } finally {
          await stopServer(srv);
        }
      }
      expect(dayIn("Pacific/Kiritimati")).not.toBe(dayIn("Pacific/Pago_Pago"));
    }),

    test_unknown_timezone_refuses_to_start: withTmp(async (tmp) => {
      for (const [args, env] of [[["--timezone", "Mars/Olympus"], {}], [[], { PLANNER_TZ: "EST5EDT-nope" }]] as [string[], Record<string, string>][]) {
        const r = await runServer(["--port", String(freePort()), "--data", tmp, ...args], env);
        expect(r.code).toBe(2);
        expect(r.stderr).toContain("argument --timezone: unknown time zone");
      }
    }),
  }, test.concurrent);
});

describe("SignInHeaderTest", () => {
  // --trust-user-header: names come from the sign-in proxy's header, never from X-User.
  let tmp: string;
  let srv: Server;
  let port: number;

  beforeAll(async () => {
    tmp = tempDir();
    const users = join(tmp, "users.json");
    writeFileSync(users, dumps({ "Alex@Agency.mil": "Alex Kim" }));
    srv = await startServer(tmp, ["--trust-user-header", "Remote-User", "--users", users]);
    port = srv.port;
  });

  afterAll(async () => {
    await stopServer(srv);
    removeDir(tmp);
  });

  async function as(who: string, method: string, path: string, body?: Json): Promise<Json> {
    // Every request also claims another name through X-User, which must never be used.
    const [code, r] = await request(port, method, path, body, { "Remote-User": who, "X-User": "Mallory" });
    expect([code < 300, r]).toEqual([true, r]);
    return r;
  }

  inOrder({
    async test_health_says_who_is_signed_in() {
      let [code, h] = await request(port, "GET", "/api/health", undefined, { "Remote-User": "alex@agency.mil" });
      expect([code, h.ok, h.signin, h.user]).toEqual([200, true, true, "Alex Kim"]);
      [code, h] = await request(port, "GET", "/api/health");
      expect([code, h.signin, h.user]).toEqual([200, true, null]); // health stays open for container checks
      // a name not in --users is shown as the proxy sent it
      expect((await request(port, "GET", "/api/health", undefined, { "Remote-User": "bo@agency.mil" }))[1].user).toBe("bo@agency.mil");
    },

    async test_requests_without_the_header_are_refused() {
      const p = await as("bo@agency.mil", "POST", "/api/plans", { name: "P", data: plan() });
      for (const headers of [{}, { "X-User": "Mallory" }, { "Remote-User": "  " }] as Record<string, string>[]) {
        for (const [method, path, body] of [["GET", "/api/plans", undefined], ["GET", "/api/plans/" + p.id, undefined],
          ["POST", "/api/plans", { name: "x" }], ["GET", "/api/integrations", undefined],
          ["PUT", "/api/plans/" + p.id, { data: plan("Sneaky") }]] as const) {
          const [code, r] = await request(port, method, path, body, headers);
          expect([method, path, headers, code]).toEqual([method, path, headers, 401]);
          expect(r.error).toContain("Remote-User");
        }
      }
      expect((await as("bo@agency.mil", "GET", "/api/plans/" + p.id)).data.items[0].name).toBe("Obj");
    },

    async test_a_header_the_proxy_did_not_replace_is_refused() {
      // fetch merges a repeated header, so send the raw request.
      const reply = await rawExchange(port, "GET /api/plans HTTP/1.1\r\nHost: 127.0.0.1\r\nRemote-User: mallory\r\n"
        + "Remote-User: alex@agency.mil\r\nConnection: close\r\n\r\n");
      expect(reply.slice(0, 64).startsWith("HTTP/1.1 401")).toBe(true);
    },

    async test_every_kind_of_change_is_attributed_to_the_signed_in_name() {
      const p = await as("ALEX@agency.mil", "POST", "/api/plans", { name: "Audit", data: plan() });
      expect(p.updated_by).toBe("Alex Kim");
      const pid = "/api/plans/" + p.id;
      const rev = (await as("bo@agency.mil", "PUT", pid, { data: plan("Moved"), base_rev: p.rev })).rev;
      await as("cy@agency.mil", "POST", pid + "/versions", { note: "Baseline", base_rev: rev });
      const first = (await as("dee@agency.mil", "GET", pid + "/versions")).at(-1).id;
      await as("dee@agency.mil", "POST", pid + "/restore", { version_id: first });
      await as("eve@agency.mil", "PATCH", pid, { name: "Renamed" });
      await as("fay@agency.mil", "PATCH", pid, { archived: true });
      const changes = (await as("bo@agency.mil", "GET", pid + "/changes")).map((c: Json) => [c.user, c.field]);
      for (const pair of [["Alex Kim", "Plan created"], ["bo@agency.mil", "Name"], ["eve@agency.mil", "Plan name"],
        ["fay@agency.mil", "Archived"]]) expect(changes).toContainEqual(pair);
      const versions = (await as("bo@agency.mil", "GET", pid + "/versions")).map((v: Json) => [v.user, v.note]);
      expect(versions).toContainEqual(["cy@agency.mil", "Baseline"]);
      expect(versions.some(([u, n]: [string, string | null]) => u === "dee@agency.mil" && (n ?? "").startsWith("Restored"))).toBe(true);
      expect((await as("bo@agency.mil", "GET", pid)).updated_by).toBe("eve@agency.mil");
      expect(dumps([changes, versions])).not.toContain("Mallory");
    },
  }, test);
});
