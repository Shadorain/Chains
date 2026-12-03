import { afterEach, describe, expect, test } from "bun:test";
import { CFG } from "./config";
import { adminCheck, adminReset, blocked, inlineScriptCsp, nameOk, originOk } from "./security";

afterEach(() => {
  CFG.allowed = new Set();
  CFG.any_host = false;
  CFG.admin_token = "";
  adminReset();
});

const req = (h: Record<string, string>) => new Headers(h);

describe("Host and Origin", () => {
  test("Host: IP literals, localhost and allowed names only", () => {
    CFG.allowed = new Set(["planner.corp"]);
    for (const ok of ["localhost", "127.0.0.1", "100.64.0.5", "::1", "fe80::1%eth0", "planner.corp"]) expect(nameOk(ok)).toBe(true);
    for (const bad of ["evil.example", "", null, "01.2.3.4", "planner.corp.evil"]) expect(nameOk(bad)).toBe(false);
    expect(blocked("GET", req({ host: "evil.example:80" }))).toEqual([403, "Host not allowed"]);
    expect(blocked("GET", req({ host: "[::1" }))).toEqual([403, "Host not allowed"]);
    expect(blocked("GET", req({ host: "[::1]:8080" }))).toBeNull();
    CFG.any_host = true;
    expect(blocked("GET", req({ host: "evil.example" }))).toBeNull();
  });

  test("Origin: the exact Host, an allowed name or this machine; never another IP or a null origin", () => {
    CFG.allowed = new Set(["planner.corp"]);
    expect(originOk("http://100.64.0.5:8080", "100.64.0.5:8080")).toBe(true);
    expect(originOk("http://100.64.0.5:8080", "127.0.0.1:8080")).toBe(false);
    expect(originOk("https://planner.corp", "127.0.0.1:8080")).toBe(true);
    for (const o of ["http://localhost:1", "http://127.9.9.9", "http://[::1]:9", "http://[0:0:0:0:0:0:0:1]", "http://[::ffff:127.0.0.1]"]) {
      expect(originOk(o, "127.0.0.1:8080")).toBe(true);
    }
    for (const o of ["http://evil.example", "http://10.0.0.9", "evil.example", "http://[::2]"]) expect(originOk(o, "127.0.0.1:8080")).toBe(false);
    const js = { host: "127.0.0.1:8080", "content-type": "application/json" };
    expect(blocked("POST", req({ ...js, origin: "null" }))).toEqual([403, "Cross-site request refused"]);
    expect(blocked("POST", req({ ...js, origin: "http://evil.example" }))).toEqual([403, "Cross-site request refused"]);
    expect(blocked("GET", req({ host: "127.0.0.1:8080", origin: "http://evil.example" }))).toBeNull();
  });

  test("writes must say application/json", () => {
    expect(blocked("POST", req({ "content-type": "text/plain" }))).toEqual([415, "Send Content-Type: application/json"]);
    expect(blocked("DELETE", req({}))).toEqual([415, "Send Content-Type: application/json"]);
    expect(blocked("PUT", req({ "content-type": "Application/JSON; charset=utf-8" }))).toBeNull();
  });

  test("the CSP hashes each inline script and only those", () => {
    const csp = inlineScriptCsp('<script>a()</script><script src="x.js"></script><SCRIPT type="m">\nb()</SCRIPT>');
    expect(csp.match(/'sha256-[^']+'/g)?.length).toBe(2);
    expect(inlineScriptCsp(null)).toContain("script-src 'self' ; style-src");
  });
});

describe("admin token lockout", () => {
  test("only distinct wrong tokens count; ten lock the client out for the window; the right one clears it", () => {
    CFG.admin_token = "the-right-admin-token";
    const t0 = 1_000_000;
    for (let i = 0; i < 15; i++) expect(adminCheck("1.2.3.4", "stale", t0)).toBe("wrong");
    expect(adminCheck("1.2.3.4", "the-right-admin-token", t0)).toBe("ok");
    for (let i = 0; i < 10; i++) expect(adminCheck("1.2.3.4", `guess-${i}`, t0)).toBe("wrong");
    expect(adminCheck("1.2.3.4", "the-right-admin-token", t0 + 1)).toBe("locked");
    expect(adminCheck("5.6.7.8", "the-right-admin-token", t0 + 1)).toBe("ok");
    expect(adminCheck("1.2.3.4", "the-right-admin-token", t0 + 15 * 60)).toBe("ok");
    expect(adminCheck("1.2.3.4", "", t0)).toBe("wrong");
  });
});
