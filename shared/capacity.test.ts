import { describe, expect, test } from "bun:test";
import { perDay, suggestSp, suggestWhy } from "./capacity";

describe("suggested planned SP (#204)", () => {
  test("velocity per available day weighs each person's days by their capacity and skips missing completed SP", () => {
    // 10 + 6 SP over 10 full days and 10 days at 50% (5 days): 16 / 15
    expect(perDay([{ completed_sp: 10, days: 10, capacity_pct: 100 }, { completed_sp: 6, days: 10, capacity_pct: 50 }, { completed_sp: null, days: 10, capacity_pct: 100 }])).toBeCloseTo(16 / 15);
    expect(perDay([{ completed_sp: null, days: 10, capacity_pct: 100 }])).toBeNull();
    expect(perDay([{ completed_sp: 3, days: 0, capacity_pct: 100 }])).toBeNull();
  });

  test("days × capacity × rate, rounded to halves, and the hover says so", () => {
    expect(suggestSp(8, 80, 1.2)).toBe(7.5); // 7.68
    expect(suggestSp(10, 100, 0.86)).toBe(8.5); // 8.6
    expect(suggestSp(0, 100, 1.2)).toBe(0);
    expect(suggestWhy(8, 80, 1.2)).toBe("8 days × 0.8 × 1.2 SP/day ≈ 7.5");
    expect(suggestWhy(1, 50, 2)).toBe("1 day × 0.5 × 2 SP/day ≈ 1");
  });
});
