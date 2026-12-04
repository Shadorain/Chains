// AdminTokenTest, AdminTokenSourceTest and AdminLockoutTest: the integrations admin token.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { chmodSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ADM, Base } from "./fakes";
import { http, inOrder, removeDir, runServer, startServer, stopServer, tempDir, type Json } from "./helpers";

describe("AdminTokenTest", () => {
  const b = new Base();

  inOrder({
    async test_integrations_need_an_admin_token_to_start() {
      const r = await runServer(["--port", "0", "--data", b.tmp, "--integrations"], { PLANNER_INTEGRATIONS_ADMIN_TOKEN: "" }, 20_000);
      expect(r.code).not.toBe(0);
      expect(r.stderr).toContain("--integrations-admin-token");
    },

    async test_settings_need_the_admin_token() {
      let [, j] = await b.call("GET", "/api/integrations", undefined, { "X-Admin-Token": "" });
      expect([j.admin, j.admin_ok]).toEqual([true, false]);
      let code: number;
      [code, j] = await b.call("PUT", "/api/integrations/jira", { enabled: true, base_url: b.fake.url, can_write: true },
        { "X-Admin-Token": "" });
      expect([code, j.admin]).toEqual([403, true]);
      [code] = await b.call("PUT", "/api/integrations/jira", { base_url: b.fake.url }, { "X-Admin-Token": "nope" });
      expect(code).toBe(403);
      await b.setupJira();
      expect((await b.call("GET", "/api/integrations"))[1].admin_ok).toBe(true);
      // Syncing is for everyone: it only reads.
      const pid = await b.newPlan();
      expect((await b.call("POST", `/api/plans/${pid}/sync`, undefined, { "X-Admin-Token": "" }))[0]).toBe(200);
    },
  }, test);
});

describe("AdminTokenSourceTest", () => {
  // The owner's unlock failed with a token that differed from the server's only in case, and nothing said where the
  // real one lives. GET now reports whether it came from the environment or the start command, for the page to say.
  const get = async (port: number, tok?: string): Promise<Json> =>
    (await http(port, "GET", "/api/integrations", { headers: tok === undefined ? {} : { "X-Admin-Token": tok }, timeout: 10_000 })).body;

  inOrder({
    async test_environment_token_unlocks_exactly() {
      const tmp = tempDir("planner-int-");
      // As a service file or `$(cat file)` may pass it: a trailing newline is not part of the token.
      const srv = await startServer(tmp, [], { PLANNER_INTEGRATIONS: "1", PLANNER_INTEGRATIONS_ADMIN_TOKEN: "z5kLry-Env-Token\n" });
      try {
        const j = await get(srv.port, "z5kLry-Env-Token");
        expect([j.enabled, j.admin, j.admin_ok, j.admin_from]).toEqual([true, true, true, "env"]);
        expect((await get(srv.port, "  z5kLry-Env-Token \t")).admin_ok).toBe(true);
        expect((await get(srv.port, "Z5kLry-Env-Token")).admin_ok).toBe(false);
      } finally {
        await stopServer(srv);
        removeDir(tmp);
      }
    },

    async test_flag_token_says_so() {
      const tmp = tempDir("planner-int-");
      const srv = await startServer(tmp, ["--integrations", "--integrations-admin-token=flag-token-1234567"]);
      try {
        const j = await get(srv.port);
        expect([j.admin_ok, j.admin_from]).toEqual([false, "flag"]);
      } finally {
        await stopServer(srv);
        removeDir(tmp);
      }
    },

    async test_token_file_and_flag_warning() {
      const tmp = tempDir("planner-int-");
      try {
        const path = join(tmp, "admin-token");
        writeFileSync(path, "file-token-abcdef12\n");
        chmodSync(path, 0o600);
        const srv = await startServer(join(tmp, "data"), ["--integrations", "--integrations-admin-token-file", path],
          { PLANNER_INTEGRATIONS_ADMIN_TOKEN: "" });
        try {
          const j = await get(srv.port, "file-token-abcdef12");
          expect([j.admin_ok, j.admin_from]).toEqual([true, "file"]);
        } finally {
          await stopServer(srv);
        }
        const r = await runServer(["--port", "0", "--data", join(tmp, "d2"), "--integrations", "--integrations-admin-token", "short"],
          { PLANNER_INTEGRATIONS_ADMIN_TOKEN: "" }, 20_000);
        expect(r.code).not.toBe(0);
        expect(r.stderr).toContain("shows the token");
        expect(r.stderr).toContain("16 characters");
      } finally {
        removeDir(tmp);
      }
    },

    async test_short_tokens_only_for_installs_that_had_one() {
      const tmp = tempDir("planner-int-");
      try {
        const start = (tok: string) => runServer(["--port", "0", "--data", tmp, "--integrations", "--backups", "0", "--host", "127.0.0.1"],
          { PLANNER_INTEGRATIONS_ADMIN_TOKEN: tok, PLANNER_QUIET: "1" }, 5000);
        expect((await start("twelve-chars")).stderr).toContain("16 characters"); // a new install
        rmSync(join(tmp, "secrets.json"));
        // An install from before the minimum, with integrations set up: its 12-character token still starts it.
        const con = new Database(join(tmp, "planner.db"));
        con.run("INSERT INTO integrations(id,token) VALUES('jira','t')");
        con.close();
        await stopServer(await startServer(tmp, ["--integrations"], { PLANNER_INTEGRATIONS_ADMIN_TOKEN: "twelve-chars" }));
        expect((await start("other-twelve")).stderr).toContain("16 characters");
        await stopServer(await startServer(tmp, ["--integrations"], { PLANNER_INTEGRATIONS_ADMIN_TOKEN: "twelve-chars" }));
      } finally {
        removeDir(tmp);
      }
    },
  }, test);
});

describe("AdminLockoutTest", () => {
  const b = new Base();
  const get = async (tok: string): Promise<Json> => (await b.call("GET", "/api/integrations", undefined, { "X-Admin-Token": tok }))[1];

  inOrder({
    async test_wrong_admin_tokens_lock_a_client_out() {
      // One stale token sent again and again is not guessing.
      for (let i = 0; i < 15; i++) expect((await get("stale-token-from-yesterday")).admin_ok).toBe(false);
      expect((await get(ADM)).admin_ok).toBe(true);
      for (let n = 0; n < 10; n++) expect((await get(`guess-${n}`)).admin_ok).toBe(false);
      const j = await get(ADM);
      expect([j.admin_ok, j.admin_locked]).toEqual([false, true]);
      const [code, r] = await b.call("PUT", "/api/integrations/jira", { interval: 0 });
      expect([code, r.locked]).toEqual([429, true]);
    },
  }, test);
});
