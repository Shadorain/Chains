import { expect, test } from "bun:test";
import { spans, workWindow } from "./whosout";

test("the window is the next ten working days, across a month end, skipping weekends and holidays", () => {
  // Saturday 2026-12-05: starts Monday; Christmas (Fri) and New Year's Day (Fri) are holidays.
  const w = workWindow("2026-12-05", new Set(["2026-12-25", "2027-01-01"]));
  expect(w).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
  const x = workWindow("2026-12-21", new Set(["2026-12-25", "2027-01-01"]));
  expect([x[0], x.length, x[x.length - 1], x.includes("2026-12-25")]).toEqual(["2026-12-21", 10, "2027-01-05", false]);
});

test("days off join over weekends and holidays; gaps of a working day split them", () => {
  const w = workWindow("2026-12-21", new Set(["2026-12-25", "2027-01-01"]));
  expect(spans(["2026-12-24", "2026-12-28", "2026-12-23", "2027-01-05", "2026-11-30"], w)).toEqual([
    { start: "2026-12-23", end: "2026-12-28", days: 3 },
    { start: "2027-01-05", end: "2027-01-05", days: 1 },
  ]);
});
