import { describe, expect, test } from "bun:test";
import { slotAt, slotsFor, type Cadence } from "./cadence";

const two: Cadence = { weeks: 2, first: "2026-11-23", pattern: "Sprint {n}", first_n: 7, ahead: 3 };

describe("sprint cadence (#203)", () => {
  test("a sprint ends on the last weekday before the next starts", () => {
    expect(slotAt(two, 0)).toEqual({ name: "Sprint 7", start: "2026-11-23", end: "2026-12-04" });
    // across a year: Dec 21, 2026 to Jan 1, 2027
    expect(slotAt(two, 2)).toEqual({ name: "Sprint 9", start: "2026-12-21", end: "2027-01-01" });
    // a Wednesday start ends on a Tuesday; three weeks over Feb 29, 2028
    expect(slotAt({ ...two, weeks: 3, first: "2028-02-23" }, 0)).toMatchObject({ start: "2028-02-23", end: "2028-03-14" });
    expect(slotAt({ ...two, weeks: 1, first: "2027-01-04", pattern: "W{n}", first_n: 1 }, 52)).toEqual({ name: "W53", start: "2028-01-03", end: "2028-01-07" });
  });

  test("the running sprint and the next few, none skipped and none sharing a day", () => {
    // Saturday Dec 5, 2026: Sprint 7 ended Friday, so Sprint 8 is next
    expect(slotsFor(two, "2026-12-05").map(s => s.name)).toEqual(["Sprint 8", "Sprint 9", "Sprint 10"]);
    // Wednesday Dec 9: Sprint 8 is running, and three more after it
    const s = slotsFor(two, "2026-12-09");
    expect(s.map(x => [x.name, x.start, x.end])).toEqual([["Sprint 8", "2026-12-07", "2026-12-18"], ["Sprint 9", "2026-12-21", "2027-01-01"],
      ["Sprint 10", "2027-01-04", "2027-01-15"], ["Sprint 11", "2027-01-18", "2027-01-29"]]);
    for (let i = 1; i < s.length; i++) expect(s[i]!.start > s[i - 1]!.end).toBe(true);
    // before the first sprint: the first ones, from the first
    expect(slotsFor({ ...two, ahead: 1 }, "2026-01-01")).toEqual([slotAt(two, 0)]);
  });
});
