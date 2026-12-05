import { describe, expect, test } from "bun:test";
import { balanceAt, ptoCheck, ptoYear, readAt, type PtoInput } from "./pto";

// A sample year, 2026, read on Dec 4: 22 of its 24 pay days are done (Dec 15 and Dec 31 are to come).
const base: PtoInput = { year: 2026, today: "2026-12-04", rates: [], own: [], joined: null, ledger: [], pto: [], carry: 80 };
const days = (a: string, n: number) => Array.from({ length: n }, (_, i) => `${a.slice(0, 8)}${String(+a.slice(8) + i).padStart(2, "0")}`);

describe("ptoYear", () => {
  test("a starting balance plus 6.67 h each pay day so far, then the rest of the year", () => {
    const r = ptoYear({ ...base, ledger: [{ id: 1, day: "2026-01-01", kind: "start", hours: 24, note: "per HR" }] });
    expect([r.start, r.rate, r.custom, r.paydays_done, r.paydays_left]).toEqual([24, 6.67, false, 22, 2]);
    expect(r.accrued).toBe(146.74);
    expect(r.balance).toBe(170.74);
    expect(r.projected).toBe(184.08);
    expect([r.payout, r.carries]).toEqual([104.08, 80]);
    expect(r.lines.map(l => l.kind)).toEqual(["start", "accrual", "today", "to_accrue", "projected", "payout", "carry"]);
    expect(r.lines[1]!.label).toBe("Accrued: 22 pay days × 6.67 h");
  });

  test("PTO taken counts 8 h a day up to today; later PTO is booked and comes off the projection", () => {
    const r = ptoYear({ ...base, pto: [{ id: 1, start: "2026-02-09", end: "2026-02-13", note: "Vacation", days: days("2026-02-09", 5) }, { id: 2, start: "2026-12-29", end: "2026-12-30", note: "Travel", days: days("2026-12-29", 2) }] });
    expect([r.taken, r.taken_days, r.booked, r.booked_days]).toEqual([40, 5, 16, 2]);
    expect(r.balance).toBe(106.74);
    expect(r.projected).toBe(104.08);
    const pto = r.lines.filter(l => l.kind === "pto" || l.kind === "booked");
    expect(pto.map(l => [l.day, l.to, l.label, l.hours, l.note])).toEqual([["2026-02-09", "2026-02-13", "PTO · 5 days", -40, "Vacation"], ["2026-12-29", "2026-12-30", "PTO · 2 days (booked)", -16, "Travel"]]);
  });

  test("a rate change mid-year applies from its day; earlier pay days keep the old rate", () => {
    const r = ptoYear({ ...base, own: [{ from: "2026-07-01", rate: 8 }] });
    // 12 pay days Jan–Jun at 6.67, then 10 Jul–Nov at 8.
    expect(r.accrued).toBe(160.04);
    expect([r.rate, r.custom]).toEqual([8, true]);
    expect(r.lines.filter(l => l.kind === "accrual").map(l => l.label)).toEqual(["Accrued: 12 pay days × 6.67 h", "Accrued: 10 pay days × 8 h"]);
    // Back to the default from September.
    const b = ptoYear({ ...base, own: [{ from: "2026-07-01", rate: 8 }, { from: "2026-09-01", rate: null }] });
    expect(b.accrued).toBe(r2(12 * 6.67 + 4 * 8 + 6 * 6.67));
    expect(b.custom).toBe(false);
  });

  test("someone who starts mid-year accrues from their start date", () => {
    const r = ptoYear({ ...base, joined: "2026-03-01" });
    expect([r.paydays_done, r.accrued, r.start]).toEqual([18, 120.06, 0]);
  });

  test("an adjustment adds its hours; a balance set from HR replaces everything before it", () => {
    const adj = ptoYear({ ...base, ledger: [{ id: 1, day: "2026-05-02", kind: "adjust", hours: -4.5, note: "payroll fix" }] });
    expect([adj.adjusted, adj.balance]).toEqual([-4.5, 142.24]);
    expect(adj.lines.find(l => l.kind === "adjust")).toEqual({ day: "2026-05-02", kind: "adjust", label: "Adjustment", hours: -4.5, note: "payroll fix" });
    const set = ptoYear({ ...base, ledger: [{ id: 1, day: "2026-06-30", kind: "set", hours: 50, note: "" }] });
    // The set includes Jun 30's pay day; the 10 after it add on.
    expect(set.balance).toBe(r2(50 + 10 * 6.67));
  });

  test("over the carryover limit is paid out; a balance under it carries as is, a negative one too", () => {
    const low = ptoYear({ ...base, pto: [{ id: 1, start: "2026-03-02", end: "2026-03-27", note: "", days: Array.from({ length: 20 }, (_, i) => `2026-03-${String(i + 2).padStart(2, "0")}`) }] });
    expect([low.projected, low.payout, low.carries]).toEqual([r2(24 * 6.67 - 160), 0, r2(24 * 6.67 - 160)]);
    const neg = ptoYear({ ...base, year: 2027, today: "2027-01-10", ledger: [{ id: 1, day: "2027-01-01", kind: "carry", hours: -7.92, note: "" }] });
    expect([neg.start, neg.neg_carry, neg.balance]).toEqual([-7.92, true, -7.92]);
    expect(neg.lines[0]!.label).toBe("Starting balance (carried over from 2026)");
  });

  test("a past year reads at Dec 31 and counts its payout; a later year before Jan 1", () => {
    expect(readAt(2025, "2026-12-04")).toBe("2025-12-31");
    expect(readAt(2027, "2026-12-04")).toBe("2026-12-31");
    const past = { ...base, year: 2025, ledger: [{ id: 1, day: "2025-12-31", kind: "payout" as const, hours: 80.08, note: "" }] };
    const r = ptoYear(past);
    expect([r.paydays_done, r.balance, r.projected, r.payout, r.carries]).toEqual([24, 80, 160.08, 80.08, 80]);
    expect(balanceAt(past, "2025-12-31", 0, false)).toBe(160.08);
  });
});

describe("ptoCheck", () => {
  test("the balance on the first day, with accrual by then and other PTO booked before it", () => {
    const inp = { ...base, pto: [{ id: 7, start: "2026-12-14", end: "2026-12-16", note: "", days: days("2026-12-14", 3) }] };
    // Nov 30's balance is 146.74; Dec 15 adds 6.67; Dec 14–16 takes 24.
    expect(ptoCheck(inp, days("2026-12-21", 3))).toEqual({ on: "2026-12-21", hours: 24, before: 129.41, after: 105.41, short: 0 });
    // Changing that entry leaves it out.
    expect(ptoCheck(inp, days("2026-12-14", 3), 7)!.before).toBe(146.74);
    // A pay day taken off still pays.
    expect(ptoCheck(base, ["2026-12-15"])!.before).toBe(r2(146.74 + 6.67));
  });

  test("short when it would go below zero, by how much", () => {
    const r = ptoCheck({ ...base, joined: "2026-11-01" }, days("2026-12-01", 3))!;
    expect([r.before, r.after, r.short]).toEqual([13.34, -10.66, 10.66]);
  });

  test("a half day (#202) takes 4 h and counts as half a day", () => {
    const inp = { ...base, pto: [{ id: 7, start: "2026-12-14", end: "2026-12-16", note: "", days: days("2026-12-14", 3), half: ["2026-12-16"] }] };
    expect(ptoCheck(inp, days("2026-12-21", 2), 0, ["2026-12-22"])).toEqual({ on: "2026-12-21", hours: 12, before: r2(129.41 + 4), after: r2(129.41 + 4 - 12), short: 0 });
    const y = ptoYear(inp);
    expect([y.taken + y.booked, y.taken_days + y.booked_days]).toEqual([20, 2.5]);
    expect(y.lines.find(l => l.kind === "pto" || l.kind === "booked")!.label).toMatch(/^PTO · 2\.5 days/);
  });
});

function r2(n: number) { return Math.round(n * 100) / 100 }

describe("ptoYear with starting balances on a day other than Jan 1", () => {
  test("Start is that entry, and only later pay days and PTO count", () => {
    const r = ptoYear({ ...base, ledger: [{ id: 1, day: "2026-03-01", kind: "start", hours: 100, note: "" }], pto: [{ id: 1, start: "2026-02-09", end: "2026-02-09", note: "", days: ["2026-02-09"] }, { id: 2, start: "2026-04-06", end: "2026-04-06", note: "", days: ["2026-04-06"] }] });
    // Mar 15 to Nov 30: 18 pay days; Feb's PTO is before the start, April's after it.
    expect([r.start, r.paydays_done, r.accrued, r.taken, r.balance]).toEqual([100, 18, 120.06, 8, 212.06]);
    expect(r.start + r.accrued - r.taken).toBe(r.balance);
    expect(r.lines[0]).toMatchObject({ day: "2026-03-01", label: "Starting balance (per HR)", hours: 100 });
  });
});
