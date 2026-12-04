// CapacityFlagsTest: OOO flags on capacity (#106) with demo sign-in's sample people. Available SP is planned SP less
// the OOO working days in the sprint (weekends and holidays never count), never below 0; a person short of their plan
// is flagged until the PM accepts, edits or keeps it, and a later OOO change re-raises a kept flag.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { inOrder, removeDir, request, startServer, stopServer, tempDir, type Json, type Server } from "./helpers";

const ADA = "ada@demo.example", PAT = "pat@demo.example", MO = "mo@demo.example", SAM = "sam@demo.example";

describe("CapacityFlagsTest", () => {
  let tmp: string;
  let srv: Server;
  let port: number;
  const id: Record<string, number> = {};
  let sp = 0, moOoo = 0;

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
  const table = () => as(MO, "GET", `/api/capacity?sprint=${sp}`);
  /** [ooo_days, available_sp, flag] for one person. */
  const row = async (who: string) => { const r = (await table()).rows.find((x: Json) => x.person_id === id[who]); return [r.ooo_days, r.available_sp, r.flag] };

  inOrder({
    async test_1_a_sprint_with_planned_sp_has_no_flags() {
      for (const p of await as(ADA, "GET", "/api/people")) id[p.login] = p.id;
      // Mon Mar 3 to Fri Mar 14, 2031; an admin's day off on Wed Mar 12 leaves 9 working days
      await as(ADA, "POST", "/api/holidays", { kind: "add", date: "2031-03-12", name: "Office closure" });
      sp = (await as(PAT, "POST", "/api/sprints", { name: "Sprint 40", start: "2031-03-03", end: "2031-03-14" })).id;
      for (const [who, n] of [[MO, 10], [SAM, 5], [PAT, 2]] as const) await as(PAT, "PATCH", `/api/capacity/${sp}/${id[who]}`, { planned_sp: n });
      const t = await table();
      expect(t.sprint.workdays).toBe(9);
      expect(t.totals).toEqual({ planned_sp: 17, available_sp: 17, completed_sp: 0, flagged: 0, completed_n: 0 });
      expect(await row(ADA)).toEqual([0, null, ""]);
    },

    async test_2_ooo_spanning_a_weekend_counts_only_the_weekdays() {
      // Fri Mar 7 to Mon Mar 10: Friday and Monday
      const r = await as(MO, "POST", "/api/ooo", { start: "2031-03-07", end: "2031-03-10" });
      moOoo = r.id;
      expect(r.capacity).toEqual([{ sprint_id: sp, sprint: "Sprint 40", planned_sp: 10, from: 10, to: 8 }]);
      expect(await row(MO)).toEqual([2, 8, "open"]);
      const t = await table();
      expect(t.totals).toMatchObject({ planned_sp: 17, available_sp: 15, flagged: 1 });
      const list = (await as(PAT, "GET", "/api/sprints")).sprints;
      expect(list.find((s: Json) => s.id === sp).totals.flagged).toBe(1);
    },

    async test_3_keep_anyway_quiets_the_flag_until_the_ooo_changes() {
      await as(PAT, "POST", `/api/capacity/${sp}/${id[MO]}/ack`, {});
      expect(await row(MO)).toEqual([2, 8, "ack"]);
      expect((await table()).totals.flagged).toBe(0);
      const h = await as(PAT, "GET", `/api/team/history?team=${(await table()).sprint.team_id}&limit=1`);
      expect(h[0].summary).toBe("Pat Manager kept Mo Member's 10 SP in Sprint 40 with 2 days OOO");
      // one more day: the acknowledgement no longer matches, so the flag is back
      const r = await as(MO, "PATCH", `/api/ooo/${moOoo}`, { end: "2031-03-11" });
      expect(r.capacity).toEqual([{ sprint_id: sp, sprint: "Sprint 40", planned_sp: 10, from: 8, to: 7 }]);
      expect(await row(MO)).toEqual([3, 7, "open"]);
      // and back to two days: it is the count that was kept, so it is quiet again
      await as(MO, "PATCH", `/api/ooo/${moOoo}`, { end: "2031-03-10" });
      expect(await row(MO)).toEqual([2, 8, "ack"]);
      await as(PAT, "DELETE", `/api/capacity/${sp}/${id[MO]}/ack`, {});
      expect(await row(MO)).toEqual([2, 8, "open"]);
    },

    async test_4_ooo_on_a_holiday_never_reduces_capacity() {
      const r = await as(MO, "POST", "/api/ooo", { start: "2031-03-12", end: "2031-03-12" });
      expect(r.capacity).toEqual([]);
      expect(await row(MO)).toEqual([2, 8, "open"]);
    },

    async test_5_ooo_partly_outside_the_sprint_counts_the_days_inside() {
      // Wed Feb 26 to Tue Mar 4: only Mon Mar 3 and Tue Mar 4 are in the sprint
      await as(SAM, "POST", "/api/ooo", { start: "2031-02-26", end: "2031-03-04" });
      expect(await row(SAM)).toEqual([2, 3, "open"]);
    },

    async test_6_several_blocks_add_up_and_available_never_goes_below_0() {
      await as(SAM, "POST", "/api/ooo", { start: "2031-03-13", end: "2031-03-14" });
      expect(await row(SAM)).toEqual([4, 1, "open"]);
      await as(PAT, "POST", "/api/ooo", { start: "2031-03-03", end: "2031-03-07" });
      expect(await row(PAT)).toEqual([5, 0, "open"]);
      expect((await table()).totals).toMatchObject({ planned_sp: 17, available_sp: 9, flagged: 3 });
    },

    async test_7_accept_and_edit_clear_the_flag() {
      // Accept: planned becomes the available number
      await as(PAT, "PATCH", `/api/capacity/${sp}/${id[SAM]}`, { planned_sp: 1, resolve: true });
      expect(await row(SAM)).toEqual([4, 1, ""]);
      // Edit: a number still above available keeps the flag, one at or below clears it
      await as(PAT, "PATCH", `/api/capacity/${sp}/${id[MO]}`, { planned_sp: 9, resolve: true });
      expect(await row(MO)).toEqual([2, 8, "open"]);
      await as(PAT, "PATCH", `/api/capacity/${sp}/${id[MO]}`, { planned_sp: 7.5, resolve: true });
      expect(await row(MO)).toEqual([2, 8, ""]);
      // more OOO later brings it back, counted from the full 10
      await as(MO, "PATCH", `/api/ooo/${moOoo}`, { end: "2031-03-11" });
      expect(await row(MO)).toEqual([3, 7, "open"]);
      await as(MO, "PATCH", `/api/ooo/${moOoo}`, { end: "2031-03-10" });
      // after Accept, lowering or raising the plan within the full SP still counts the OOO once
      await as(PAT, "PATCH", `/api/capacity/${sp}/${id[MO]}`, { planned_sp: 6 });
      expect(await row(MO)).toEqual([2, 8, ""]);
      await as(PAT, "PATCH", `/api/capacity/${sp}/${id[MO]}`, { planned_sp: 8 });
      expect(await row(MO)).toEqual([2, 8, ""]);
      await as(PAT, "PATCH", `/api/capacity/${sp}/${id[MO]}`, { planned_sp: 9 });
      expect(await row(MO)).toEqual([2, 8, "open"]);
      // a plan above the full SP is the new full SP
      await as(PAT, "PATCH", `/api/capacity/${sp}/${id[MO]}`, { planned_sp: 12 });
      expect(await row(MO)).toEqual([2, 10, "open"]);
      // with no accepted flag behind it, a plain planned number is the full SP again
      await as(PAT, "PATCH", `/api/capacity/${sp}/${id[MO]}`, { planned_sp: 10 });
      expect(await row(MO)).toEqual([2, 8, "open"]);
      // copying forward takes the full SP
      expect((await as(PAT, "GET", `/api/capacity?sprint=${sp}`)).rows.find((x: Json) => x.person_id === id[SAM])).toMatchObject({ planned_sp: 1, base_sp: 5 });
    },

    async test_8_removing_the_ooo_clears_the_flag() {
      const r = await as(MO, "DELETE", `/api/ooo/${moOoo}`, {});
      expect(r.capacity).toEqual([{ sprint_id: sp, sprint: "Sprint 40", planned_sp: 10, from: 8, to: 10 }]);
      expect(await row(MO)).toEqual([0, 10, ""]);
    },

    async test_9_who_may_keep_a_flag_and_when() {
      const [c, r] = await call(MO, "POST", `/api/capacity/${sp}/${id[PAT]}/ack`, {});
      expect([c, r.error]).toEqual([403, "Only an admin or the team's PM can change sprints and story points"]);
      const [c2, r2] = await call(PAT, "POST", `/api/capacity/${sp}/${id[MO]}/ack`, {});
      expect([c2, r2.error]).toEqual([400, "There is nothing to keep: the planned SP fits"]);
    },

    async test_9b_a_past_sprint_shows_the_numbers_but_no_flag() {
      const past = (await as(PAT, "POST", "/api/sprints", { name: "Old", start: "2020-01-06", end: "2020-01-17" })).id;
      await as(PAT, "PATCH", `/api/capacity/${past}/${id[MO]}`, { planned_sp: 6 });
      const r = await as(MO, "POST", "/api/ooo", { start: "2020-01-06", end: "2020-01-07" });
      expect(r.capacity).toEqual([]);
      const t = await as(MO, "GET", `/api/capacity?sprint=${past}`);
      expect(t.ended).toBe(true);
      expect(t.rows.find((x: Json) => x.person_id === id[MO])).toMatchObject({ ooo_days: 2, available_sp: 4, flag: "" });
      expect(t.totals.flagged).toBe(0);
    },
  }, test);
});
