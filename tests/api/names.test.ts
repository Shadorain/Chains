// NamesTest: display names from the sign-in proxy's --name-header (#153): taken on first sign-in, updated when the
// identity provider's name changes, never over a name set in People & teams, and ignored without the setting.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { freePort, removeDir, request, runServer, startServer, stopServer, tempDir, type Json, type Server } from "./helpers";

const ADMIN = "root@agency.mil";

async function signIn(port: number, login: string, name?: string): Promise<Json> {
  const h: Record<string, string> = { "Remote-User": login };
  if (name !== undefined) h["X-Forwarded-Name"] = name;
  const [code, r] = await request(port, "GET", "/api/me", undefined, h);
  expect(code).toBe(200);
  return r.person;
}

describe("NamesTest", () => {
  let tmp: string;
  let srv: Server;

  beforeAll(async () => {
    tmp = tempDir();
    srv = await startServer(tmp, ["--trust-user-header", "Remote-User", "--admins", ADMIN], { PLANNER_NAME_HEADER: "X-Forwarded-Name" });
  });

  afterAll(async () => {
    await stopServer(srv);
    removeDir(tmp);
  });

  test("first sign-in takes the name from the header, and History and health show it", async () => {
    const p = await signIn(srv.port, "ana@agency.mil", "Ana López");
    expect([p.login, p.name]).toEqual(["ana@agency.mil", "Ana López"]);
    const [, h] = await request(srv.port, "GET", "/api/health", undefined, { "Remote-User": "ana@agency.mil", "X-Forwarded-Name": "Ana López" });
    expect(h.user).toBe("Ana López");
    const [, pl] = await request(srv.port, "POST", "/api/plans", { name: "P", data: {} }, { "Remote-User": "ana@agency.mil" });
    const [, vs] = await request(srv.port, "GET", `/api/plans/${pl.id}/versions`, undefined, { "Remote-User": "ana@agency.mil" });
    expect(vs[0].user).toBe("Ana López");
  });

  test("a name changed in the identity provider shows from the next sign-in; a request without the header keeps it", async () => {
    await signIn(srv.port, "ben@agency.mil", "Ben Carter");
    expect((await signIn(srv.port, "ben@agency.mil", "Ben Carter-Lee")).name).toBe("Ben Carter-Lee");
    expect((await signIn(srv.port, "ben@agency.mil")).name).toBe("Ben Carter-Lee");
    // Two copies (one a browser sent, passed on) are not trusted.
    expect((await signIn(srv.port, "ben@agency.mil", "Ben Carter-Lee, Mallory")).name).toBe("Ben Carter-Lee");
  });

  test("a name set in People & teams wins over the header, and clearing it brings the header's back", async () => {
    const p = await signIn(srv.port, "cy@agency.mil", "Cy Old");
    await signIn(srv.port, ADMIN, "Root Admin");
    const [code, set] = await request(srv.port, "PATCH", `/api/people/${p.id}`, { name: "Cyrus (ops)" }, { "Remote-User": ADMIN });
    expect([code, set.name]).toEqual([200, "Cyrus (ops)"]);
    expect((await signIn(srv.port, "cy@agency.mil", "Cy New")).name).toBe("Cyrus (ops)");
    const [, cleared] = await request(srv.port, "PATCH", `/api/people/${p.id}`, { name: "" }, { "Remote-User": ADMIN });
    expect(cleared.name).toBe("Cy New");
  });
});

describe("NamesOffTest", () => {
  test("without --name-header the header changes nothing", async () => {
    const tmp = tempDir();
    const srv = await startServer(tmp, ["--trust-user-header", "Remote-User"]);
    try {
      expect((await signIn(srv.port, "ana@agency.mil", "Ana López")).name).toBe("ana@agency.mil");
      expect((await signIn(srv.port, "ana@agency.mil", "Ana López")).name).toBe("ana@agency.mil");
    } finally {
      await stopServer(srv);
      removeDir(tmp);
    }
  });

  test("--name-header needs --trust-user-header", async () => {
    const tmp = tempDir();
    try {
      const r = await runServer(["--port", String(freePort()), "--data", tmp, "--name-header", "X-Forwarded-Name"]);
      expect([r.code !== 0, r.stderr.includes("--name-header is set by the sign-in proxy")]).toEqual([true, true]);
    } finally {
      removeDir(tmp);
    }
  });
});
