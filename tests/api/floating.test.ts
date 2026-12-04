// FloatingTest: floating holidays (#149) with demo sign-in's sample people: who sets the allowance, marking days and
// the over-allowance refusal, the calendar-year reset, capacity, the reminder and the change log.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { inOrder, removeDir, request, startServer, stopServer, tempDir, type Json, type Server } from "./helpers";

const ADA = "ada@demo.example", PAT = "pat@demo.example", MO = "mo@demo.example", SAM = "sam@demo.example";

describe("FloatingTest", () => {
  let tmp: string;
  let srv: Server;
  let port: number;
  const id: Record<string, number> = {};
  let first = 0;

  beforeAll(async () => {
    tmp = tempDir();
    srv = await startServer(tmp, ["--demo-users"]);
    port = srv.port;
  });

  afterAll(async () => {
    await stopServer(srv);
    removeDir(tmp);
  });

  const call = (who: string, method: string, path: string, body?: Json) => request(port, method, path, body, { "X-Demo-User": who });
  async function as(who: string, method: string, path: string, body?: Json): Promise<Json> {
    const [code, r] = await call(who, method, path, body);
    expect([code < 300, r]).toEqual([true, r]);
    return r;
  }
  async function refused(who: string, method: string, path: string, body: Json, code: number): Promise<string> {
    const [c, r] = await call(who, method, path, body);
    expect([c, r]).toEqual([code, { error: expect.any(String) }]);
    return r.error as string;
  }
  /** [allowance, used, left] per person in `year`, as `who` sees them, by login. */
  async function bal(who: string, year: number): Promise<Record<string, number[]>> {
    const f = (await as(who, "GET", `/api/ooo?from=${year}-01-01&to=${year}-01-31`)).floating;
    const login = (pid: number) => Object.keys(id).find(k => id[k] === pid)!;
    return Object.fromEntries(f.people.map((b: Json) => [login(b.person_id), [b.allowance, b.used, b.left]]));
  }

  inOrder({
    async test_1_only_an_admin_sets_everyones_allowance() {
      for (const p of await as(ADA, "GET", "/api/people")) id[p.login] = p.id;
      // The demo starts everyone on 2 a year.
      expect((await as(MO, "GET", "/api/ooo?from=2030-01-01&to=2030-01-31")).floating.default).toBe(2);
      expect(await refused(PAT, "PUT", "/api/floating/default", { allowance: 3 }, 403)).toContain("admin");
      expect(await refused(ADA, "PUT", "/api/floating/default", { allowance: 2.5 }, 400)).toContain("whole number");
      await refused(ADA, "PUT", "/api/floating/default", { allowance: -1 }, 400);
      await as(ADA, "PUT", "/api/floating/default", { allowance: 3 });
      // Members see only their own balance; a PM their team's.
      expect(await bal(MO, 2030)).toEqual({ [MO]: [3, 0, 3] });
      expect(Object.keys(await bal(PAT, 2030)).sort()).toEqual([ADA, MO, PAT, SAM]);
    },

    async test_2_a_pm_or_admin_sets_one_persons_allowance() {
      expect(await refused(MO, "PUT", `/api/floating/people/${id[MO]}`, { allowance: 9 }, 403)).toContain("PM");
      await refused(SAM, "PUT", `/api/floating/people/${id[MO]}`, { allowance: 9 }, 403);
      // only an admin changes an admin's
      expect(await refused(PAT, "PUT", `/api/floating/people/${id[ADA]}`, { allowance: 9 }, 403)).toBe("Only an admin can change an admin's floating holidays");
      const b = await as(PAT, "PUT", `/api/floating/people/${id[MO]}`, { allowance: 1 });
      expect([b.allowance, b.own]).toEqual([1, true]);
      expect((await bal(PAT, 2030))[MO]).toEqual([1, 0, 1]);
      // null goes back to everyone's
      await as(ADA, "PUT", `/api/floating/people/${id[MO]}`, { allowance: null });
      expect((await bal(PAT, 2030))[MO]).toEqual([3, 0, 3]);
      await as(PAT, "PUT", `/api/floating/people/${id[MO]}`, { allowance: 2 });
      const log = (await as(ADA, "GET", "/api/team/history?limit=4")).map((c: Json) => c.summary);
      expect(log).toEqual([
        "Pat Manager gave Mo Member 2 floating holidays a year",
        "Ada Admin put Mo Member back on everyone's floating holidays",
        "Pat Manager gave Mo Member 1 floating holiday a year",
        "Ada Admin set everyone's floating holidays to 3 a year",
      ]);
    },

    async test_3_marking_floating_days_and_the_refusal() {
      // Old-style entries without a type are plain OOO.
      const plain = await as(MO, "POST", "/api/ooo", { start: "2030-02-04", end: "2030-02-08" });
      expect(plain.kind).toBe("ooo");
      // Fri Mar 1 to Mon Mar 4, 2030: 2 working days (the weekend doesn't count) of Mo's 2.
      const f = await as(MO, "POST", "/api/ooo", { start: "2030-03-01", end: "2030-03-04", kind: "floating" });
      first = f.id;
      expect((await bal(MO, 2030))[MO]).toEqual([2, 2, 0]);
      expect(await refused(MO, "POST", "/api/ooo", { start: "2030-05-06", end: "2030-05-06", kind: "floating" }, 400))
        .toBe("That would use 1 floating holiday in 2030, but Mo Member has 0 of 2 left");
      // Turning plain OOO into a floating holiday is checked the same way.
      await refused(MO, "PATCH", `/api/ooo/${plain.id}`, { kind: "floating", rev: plain.rev }, 400);
      await refused(MO, "POST", "/api/ooo", { start: "2030-05-06", end: "2030-05-06", kind: "pto" }, 400);
      // Shrinking it gives a day back; a holiday (Memorial Day, May 27 2030) uses none.
      await as(MO, "PATCH", `/api/ooo/${first}`, { end: "2030-03-01", rev: f.rev });
      await as(MO, "POST", "/api/ooo", { start: "2030-05-27", end: "2030-05-27", kind: "floating" });
      expect((await bal(MO, 2030))[MO]).toEqual([2, 1, 1]);
      const p = await as(MO, "PATCH", `/api/ooo/${plain.id}`, { end: "2030-02-04", kind: "floating", rev: plain.rev });
      expect([p.kind, (await bal(MO, 2030))[MO]]).toEqual(["floating", [2, 2, 0]]);
      const log = (await as(ADA, "GET", "/api/team/history?limit=1"))[0].summary;
      expect(log).toBe("Mo Member changed their floating holiday from Feb 4 to 8, 2030 to Feb 4, 2030");
      // With none left, a note change on a floating day still saves; it uses no more days.
      await as(PAT, "PUT", `/api/floating/people/${id[MO]}`, { allowance: 1 });
      const n = await as(MO, "PATCH", `/api/ooo/${p.id}`, { note: "Errands", rev: p.rev });
      expect([n.note, n.kind]).toEqual(["Errands", "floating"]);
      await refused(MO, "PATCH", `/api/ooo/${p.id}`, { start: "2030-02-05", end: "2030-02-05", rev: n.rev }, 400);
      await as(PAT, "PUT", `/api/floating/people/${id[MO]}`, { allowance: 2 });
    },

    async test_4_the_balance_starts_again_each_year() {
      // Nothing carries over: 2031 starts at the full allowance, whatever 2030 used.
      expect((await bal(MO, 2031))[MO]).toEqual([2, 0, 2]);
      // An entry across New Year counts in each year it falls in: Mon Dec 30, 2030 in 2030 (none left there).
      await refused(MO, "POST", "/api/ooo", { start: "2030-12-30", end: "2031-01-02", kind: "floating" }, 400);
      // Jan 1 is a holiday: Thu Jan 2 and Fri Jan 3, 2031 use both of 2031's.
      await as(MO, "POST", "/api/ooo", { start: "2031-01-01", end: "2031-01-03", kind: "floating" });
      expect([(await bal(MO, 2030))[MO], (await bal(MO, 2031))[MO], (await bal(MO, 2032))[MO]]).toEqual([[2, 2, 0], [2, 2, 0], [2, 0, 2]]);
    },

    async test_5_floating_days_reduce_capacity() {
      const team = (await as(ADA, "GET", "/api/me")).team.id;
      const s = await as(PAT, "POST", "/api/sprints", { team_id: team, name: "Float sprint", start: "2032-03-01", end: "2032-03-12" });
      await as(PAT, "PATCH", `/api/capacity/${s.id}/${id[SAM]}`, { planned_sp: 10 });
      const o = await as(SAM, "POST", "/api/ooo", { start: "2032-03-02", end: "2032-03-03", kind: "floating" });
      expect(o.capacity.map((c: Json) => [c.from, c.to])).toEqual([[10, 8]]);
      const row = (await as(PAT, "GET", `/api/capacity?sprint=${s.id}`)).rows.find((r: Json) => r.person_id === id[SAM]);
      expect([row.ooo_days, row.available_sp]).toEqual([2, 8]);
    },

    async test_6_the_november_reminder() {
      const h = await as(MO, "GET", "/api/health"), y = +h.today.slice(0, 4);
      const pat = (await as(PAT, "GET", "/api/ooo")).floating.reminder, mo = (await as(MO, "GET", "/api/ooo")).floating.reminder;
      if (h.today.slice(5) < "11-01") { expect([pat, mo]).toEqual([null, null]); return }
      // From 1 November: the PM sees everyone with days left this year, a member only themselves.
      expect([pat.year, pat.by]).toEqual([y, `${y}-12-31`]);
      expect(pat.people.every((p: Json) => p.left > 0)).toBe(true);
      expect(pat.people.map((p: Json) => p.person_id)).toContain(id[MO]);
      expect(mo.people.map((p: Json) => [p.person_id, p.left])).toEqual([[id[MO], 2]]);
    },

    async test_7_zero_hides_it_and_refuses_floating_days() {
      await as(ADA, "PUT", "/api/floating/default", { allowance: 0 });
      await as(ADA, "PUT", `/api/floating/people/${id[MO]}`, { allowance: null });
      expect((await as(MO, "GET", "/api/ooo")).floating).toBe(null);
      expect(await refused(SAM, "POST", "/api/ooo", { start: "2033-03-01", end: "2033-03-01", kind: "floating" }, 400)).toBe("Sam Member has no floating holidays in 2033");
      // Days already marked stay floating holidays.
      expect((await as(MO, "GET", "/api/ooo?from=2031-01-01&to=2031-01-31")).ooo.map((o: Json) => o.kind)).toEqual(["floating"]);
    },
  }, test);
});
