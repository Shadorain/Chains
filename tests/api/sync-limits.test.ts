// SyncLimitsTest: manual sync rate limit, single flight and pull timeout. In a file of its own: a slow tracker is the
// point, so it runs beside the other files.
import { describe, expect, test } from "bun:test";
import { ADM, Base, linkedPlan } from "./fakes";
import { inOrder } from "./helpers";

describe("SyncLimitsTest", () => {
  const b = new Base({ args: ["--integrations", "--integrations-admin-token", ADM, "--integrations-pull-timeout", "5"] });

  inOrder({
    async test_manual_sync_is_rate_limited_single_flight_and_bounded() {
      await b.setupJira();
      let pid = await b.newPlan(linkedPlan("limits = 1"));
      expect((await b.call("POST", `/api/plans/${pid}/sync`))[0]).toBe(200);
      let [code, st] = await b.call("POST", `/api/plans/${pid}/sync`);
      expect(code).toBe(429);
      expect(st.records).not.toBeNull();
      b.fake.reqs.length = 0;
      // A slow tracker: three pages at 2.2s each pass the 5s limit; a second sync meanwhile doesn't start another.
      b.fake.delay = 2.2;
      pid = await b.newPlan(linkedPlan("limits = 2"));
      const first = b.call("POST", `/api/plans/${pid}/sync`);
      await Bun.sleep(800); // the server's pull timeout runs on its own wall clock: let the first sync get going
      [code, st] = await b.call("POST", `/api/plans/${pid}/sync`);
      expect([code, st.running]).toEqual([202, true]);
      [code, st] = await first;
      b.fake.delay = 0;
      expect(code).toBe(502);
      expect(st.error).toContain("longer than the server allows");
      expect(b.fake.reqs.length).toBeLessThanOrEqual(3);
    },
  }, test);
});
