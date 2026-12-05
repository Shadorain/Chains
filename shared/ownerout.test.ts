import { describe, expect, test } from "bun:test";
import { outIn, outRuns, taskSpan } from "./ownerout";

const T = (o: Partial<{ status: string; startBy: string; startedOn: string; due: string }>) => ({ status: "todo", startBy: "", startedOn: "", due: "", ...o });
const today = "2026-12-07", sprint = { start: "2026-12-07", end: "2026-12-18" };

describe("owner out (#200)", () => {
  test("runs of days out skip part-day OOO and join across a weekend", () => {
    expect(outRuns(3, [
      { day: "2026-12-10", type: "pto" }, { day: "2026-12-11", type: "holiday" }, { day: "2026-12-14", type: "pto" },
      { day: "2026-12-15", type: "ooo", from: "13:00", to: "15:00" }, { day: "2026-12-16", type: "pto" },
    ])).toEqual([{ person_id: 3, start: "2026-12-10", end: "2026-12-14" }, { person_id: 3, start: "2026-12-16", end: "2026-12-16" }]);
    expect(outRuns(3, [{ day: "2026-12-15", type: "ooo", from: "09:00", to: "17:00" }])).toEqual([]);
  });

  test("a task counts from today to its due date, its sprint without dates, and never once done", () => {
    expect(taskSpan(T({ startBy: "2026-12-01", due: "2026-12-12" }), today, null)).toEqual(["2026-12-07", "2026-12-12"]);
    expect(taskSpan(T({ startedOn: "2026-12-09", startBy: "2026-12-20", due: "2026-12-30" }), today, null)).toEqual(["2026-12-09", "2026-12-30"]);
    expect(taskSpan(T({ due: "2026-12-20" }), today, sprint)).toEqual(["2026-12-20", "2026-12-20"]);
    expect(taskSpan(T({}), today, sprint)).toEqual(["2026-12-07", "2026-12-18"]);
    expect(taskSpan(T({}), today, null)).toBeNull();
    expect(taskSpan(T({ status: "done", due: "2026-12-20" }), today, sprint)).toBeNull();
    // Overdue and not done: still at risk today.
    expect(taskSpan(T({ status: "doing", due: "2026-12-01" }), today, null)).toEqual([today, today]);
  });

  test("a run overlaps when it shares a day, ends included", () => {
    const runs = [{ person_id: 1, start: "2026-12-08", end: "2026-12-12" }];
    expect(outIn(runs, "2026-12-12", "2026-12-20")).toEqual(runs[0]!);
    expect(outIn(runs, "2026-12-01", "2026-12-08")).toEqual(runs[0]!);
    expect(outIn(runs, "2026-12-13", "2026-12-20")).toBeNull();
  });
});
