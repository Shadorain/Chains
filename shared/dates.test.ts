import { describe, expect, test } from "bun:test";
import { dayNum, holidayDates, holidays, isoDay, isTimeZone, isWorkday, observed, oooDays, payDays, today, weekday, workdays } from "./dates";

const dates = (y: number) => observed(y).map(h => h.date);

describe("day numbers", () => {
  test("round-trip and refuse days that don't exist", () => {
    expect(dayNum("1970-01-01")).toBe(0);
    expect(isoDay(dayNum("2028-02-29")!)).toBe("2028-02-29");
    for (const bad of ["2027-02-29", "2026-02-31", "2026-13-01", "2026-00-10", "2026-1-01", "", "2026-01-01T00:00"]) expect(dayNum(bad)).toBeNull();
    expect(weekday(dayNum("2026-12-07")!)).toBe(0); // Monday
    expect(weekday(dayNum("2026-12-06")!)).toBe(6); // Sunday
  });
});

describe("observed federal holidays", () => {
  test("2024–2030 match OPM's observed dates", () => {
    expect(dates(2024)).toEqual(["2024-01-01", "2024-01-15", "2024-02-19", "2024-05-27", "2024-06-19", "2024-07-04", "2024-09-02", "2024-10-14", "2024-11-11", "2024-11-28", "2024-12-25"]);
    expect(dates(2025)).toEqual(["2025-01-01", "2025-01-20", "2025-02-17", "2025-05-26", "2025-06-19", "2025-07-04", "2025-09-01", "2025-10-13", "2025-11-11", "2025-11-27", "2025-12-25"]);
    expect(dates(2026)).toEqual(["2026-01-01", "2026-01-19", "2026-02-16", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-10-12", "2026-11-11", "2026-11-26", "2026-12-25"]);
    expect(dates(2029)).toEqual(["2029-01-01", "2029-01-15", "2029-02-19", "2029-05-28", "2029-06-19", "2029-07-04", "2029-09-03", "2029-10-08", "2029-11-12", "2029-11-22", "2029-12-25"]);
    expect(dates(2030)).toEqual(["2030-01-01", "2030-01-21", "2030-02-18", "2030-05-27", "2030-06-19", "2030-07-04", "2030-09-02", "2030-10-14", "2030-11-11", "2030-11-28", "2030-12-25"]);
  });

  test("2027: weekend holidays move, and New Year's Day 2028 is observed on Friday Dec 31, 2027", () => {
    const h = Object.fromEntries(observed(2027).map(x => [x.name + (x.date.startsWith("2027-12-31") ? " (2028)" : ""), x.date]));
    expect(h["Juneteenth"]).toBe("2027-06-18"); // Saturday → Friday
    expect(h["Independence Day"]).toBe("2027-07-05"); // Sunday → Monday
    expect(h["Christmas Day"]).toBe("2027-12-24"); // Saturday → Friday
    expect(h["New Year's Day (2028)"]).toBe("2027-12-31");
    expect(dates(2027)).toHaveLength(12);
  });

  test("2028: no New Year's Day of its own, Veterans Day Saturday → Friday", () => {
    expect(dates(2028)).toEqual(["2028-01-17", "2028-02-21", "2028-05-29", "2028-06-19", "2028-07-04", "2028-09-04", "2028-10-09", "2028-11-10", "2028-11-23", "2028-12-25"]);
  });

  test("every observed date is a weekday; a year lacks only a New Year's Day observed the Dec 31 before", () => {
    for (let y = 2000; y <= 2100; y++) {
      for (const d of dates(y)) expect([d, weekday(dayNum(d)!) < 5]).toEqual([d, true]);
      const saturdayNewYear = weekday(dayNum(`${y}-01-01`)!) === 5;
      expect([y, new Set(observed(y).map(h => h.name)).size]).toEqual([y, saturdayNewYear ? 10 : 11]);
    }
  });

  test("a Sunday New Year's Day moves to Monday Jan 2 (2023)", () => {
    expect(dates(2023)[0]).toBe("2023-01-02");
    expect(dates(2022)).not.toContain("2022-01-01");
    expect(dates(2021)).toContain("2021-12-31");
  });
});

describe("holidays with admin overrides", () => {
  test("turned off for a year, extra days added, sorted, other years untouched", () => {
    const o = { off: ["2026-10-12"], add: [{ date: "2026-12-24", name: "Christmas Eve" }, { date: "2027-12-23", name: "Shutdown" }] };
    const h = holidays(2026, o);
    expect(h.map(x => x.date)).not.toContain("2026-10-12");
    expect(h.slice(-2)).toEqual([{ date: "2026-12-24", name: "Christmas Eve" }, { date: "2026-12-25", name: "Christmas Day" }]);
    expect(h).toHaveLength(11);
    expect(holidays(2025, o)).toEqual(observed(2025));
    expect(holidays(2027, o).map(x => x.date)).toContain("2027-12-23");
  });

  test("an added day that is already a holiday counts once; a bad date throws", () => {
    expect(holidays(2026, { add: [{ date: "2026-12-25", name: "Xmas" }] })).toHaveLength(11);
    expect(() => holidays(2026, { add: [{ date: "2026-02-30", name: "x" }] })).toThrow("Not a date");
  });

  test("holidayDates spans years", () => {
    expect([...holidayDates("2027-12-20", "2028-01-20")]).toEqual(["2027-12-24", "2027-12-31", "2028-01-17"]);
  });
});

describe("working days", () => {
  const H = holidayDates("2026-01-01", "2028-12-31");

  test("isWorkday", () => {
    expect(isWorkday("2026-12-04")).toBe(true); // Friday
    expect(isWorkday("2026-12-05")).toBe(false); // Saturday
    expect(isWorkday("2026-12-25", H)).toBe(false);
    expect(isWorkday("2026-12-25")).toBe(true);
  });

  test("weekends and whole weeks", () => {
    expect(workdays("2026-12-07", "2026-12-13")).toBe(5); // Mon–Sun
    expect(workdays("2026-12-07", "2026-12-20")).toBe(10);
    expect(workdays("2026-12-05", "2026-12-06")).toBe(0); // a weekend alone
  });

  test("ranges that start or end on a weekend", () => {
    expect(workdays("2026-12-05", "2026-12-11")).toBe(5); // Sat–Fri
    expect(workdays("2026-12-07", "2026-12-12")).toBe(5); // Mon–Sat
    expect(workdays("2026-12-06", "2026-12-19")).toBe(10); // Sun–Sat
  });

  test("one-day ranges and reversed ranges", () => {
    expect(workdays("2026-12-04", "2026-12-04")).toBe(1);
    expect(workdays("2026-12-05", "2026-12-05")).toBe(0);
    expect(workdays("2026-12-25", "2026-12-25", H)).toBe(0);
    expect(workdays("2026-12-10", "2026-12-09")).toBe(0);
  });

  test("holidays, including ones on weekends, which never subtract twice", () => {
    expect(workdays("2026-12-21", "2026-12-25", H)).toBe(4);
    expect(workdays("2026-11-23", "2026-11-27", H)).toBe(4); // Thanksgiving
    expect(workdays("2026-12-21", "2026-12-27", ["2026-12-26", "2026-12-25", "2026-12-25"])).toBe(4); // a Saturday "holiday" changes nothing
  });

  test("month and year boundaries", () => {
    expect(workdays("2026-01-01", "2026-12-31")).toBe(261);
    expect(workdays("2026-01-01", "2026-12-31", H)).toBe(250);
    expect(workdays("2026-02-26", "2026-03-04")).toBe(5); // Thu–Wed over Feb/Mar
    expect(workdays("2028-02-28", "2028-03-01")).toBe(3); // leap day
    expect(workdays("2027-12-27", "2028-01-07", H)).toBe(9); // Dec 31 off, Jan 1 2028 is Saturday
    expect(workdays("2026-12-28", "2027-01-08", H)).toBe(9); // Jan 1 2027 (Friday) off
  });

  test("agrees with a day-by-day count", () => {
    const a = dayNum("2026-11-15")!;
    for (let len = 0; len < 60; len++) {
      for (let s = 0; s < 7; s++) {
        let n = 0;
        for (let d = a + s; d <= a + s + len; d++) if (weekday(d) < 5 && !H.has(isoDay(d))) n++;
        expect(workdays(isoDay(a + s), isoDay(a + s + len), H)).toBe(n);
      }
    }
  });

  test("bad dates throw", () => {
    expect(() => workdays("2026-02-30", "2026-03-01")).toThrow("Not a date");
  });
});

describe("OOO working days in a range", () => {
  const H = holidayDates("2026-01-01", "2027-12-31");
  const sprint = ["2026-12-07", "2026-12-18"] as const; // two weeks, Mon–Fri

  test("a block spanning a weekend counts only weekdays", () => {
    expect(oooDays([{ from: "2026-12-10", to: "2026-12-15" }], ...sprint, H)).toBe(4); // Thu–Tue
  });

  test("a block on a holiday doesn't count the holiday", () => {
    expect(oooDays([{ from: "2026-12-21", to: "2026-12-31" }], "2026-12-21", "2027-01-01", H)).toBe(8); // 9 weekdays, Dec 25 off
    expect(oooDays([{ from: "2026-12-25", to: "2026-12-25" }], "2026-12-21", "2026-12-31", H)).toBe(0);
  });

  test("a block partly outside the range counts only the part inside", () => {
    expect(oooDays([{ from: "2026-12-01", to: "2026-12-08" }], ...sprint, H)).toBe(2);
    expect(oooDays([{ from: "2026-12-17", to: "2027-01-10" }], ...sprint, H)).toBe(2);
    expect(oooDays([{ from: "2026-11-01", to: "2027-01-31" }], ...sprint, H)).toBe(10);
    expect(oooDays([{ from: "2026-11-01", to: "2026-12-06" }], ...sprint, H)).toBe(0);
  });

  test("several blocks add up, and overlapping blocks count a day once", () => {
    const blocks = [{ from: "2026-12-07", to: "2026-12-08" }, { from: "2026-12-11", to: "2026-12-11" }, { from: "2026-12-16", to: "2026-12-21" }];
    expect(oooDays(blocks, ...sprint, H)).toBe(6);
    expect(oooDays([...blocks, { from: "2026-12-08", to: "2026-12-11" }], ...sprint, H)).toBe(8);
    expect(oooDays([], ...sprint, H)).toBe(0);
  });

  test("a reversed block counts nothing", () => {
    expect(oooDays([{ from: "2026-12-10", to: "2026-12-08" }], ...sprint, H)).toBe(0);
  });
});

describe("today in a time zone", () => {
  test("the zone decides the date at one instant", () => {
    const at = new Date("2026-12-04T23:30:00Z");
    expect(today("UTC", at)).toBe("2026-12-04");
    expect(today("Asia/Tokyo", at)).toBe("2026-12-05");
    expect(today("America/Los_Angeles", at)).toBe("2026-12-04");
    expect(today("Pacific/Kiritimati", new Date("2026-12-31T10:00:00Z"))).toBe("2027-01-01");
    expect(today("Pacific/Pago_Pago", new Date("2027-01-01T10:00:00Z"))).toBe("2026-12-31");
  });

  test("isTimeZone", () => {
    expect(isTimeZone("America/New_York")).toBe(true);
    expect(isTimeZone("UTC")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone("")).toBe(false);
  });
});

describe("payDays", () => {
  test("the 15th and the last day of each month, whatever its length", () => {
    const p = payDays(2028);
    expect(p).toHaveLength(24);
    expect(p.slice(0, 4)).toEqual(["2028-01-15", "2028-01-31", "2028-02-15", "2028-02-29"]);
    expect(payDays(2027)[3]).toBe("2027-02-28");
    expect(p.slice(6, 8)).toEqual(["2028-04-15", "2028-04-30"]);
    expect(p.at(-1)).toBe("2028-12-31");
    expect([...p].sort()).toEqual(p);
  });
});
