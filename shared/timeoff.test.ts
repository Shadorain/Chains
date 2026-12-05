import { describe, expect, test } from "bun:test";
import { badDays, entryDays, fullDay, hoursOf, shiftDays, shortSpan, tally, timeMin, workingDays, type DaySpec } from "./timeoff";

const H = new Set(["2027-01-18"]); // MLK Day
const types = (ds: DaySpec[]) => ds.map(d => `${d.day.slice(8)}${d.type[0]}`).join(" ");

describe("time off types per day", () => {
  test("times are quarter hours, from before to", () => {
    expect([timeMin("13:30"), timeMin("00:00"), timeMin("24:00")]).toEqual([810, 0, 1440]);
    expect([timeMin("13:10"), timeMin("24:15"), timeMin("9:00"), timeMin(900)]).toEqual([null, null, null, null]);
    expect([hoursOf("13:00", "15:30"), shortSpan("13:00", "15:30"), shortSpan("09:00", "10:00"), shortSpan("10:00", "12:00")]).toEqual([2.5, "1–3:30", "9–10", "10–12"]);
    expect([fullDay("09:00", "17:00"), fullDay("08:00", "17:30"), fullDay("09:15", "17:00")]).toEqual([true, true, false]);
  });

  test("an entry's working days skip weekends and holidays", () => {
    expect(workingDays("2027-01-14", "2027-01-20", H)).toEqual(["2027-01-14", "2027-01-15", "2027-01-19", "2027-01-20"]);
  });

  test("an entry saved before types is the legacy type on every working day", () => {
    expect(types(entryDays("2027-01-14", "2027-01-20", null, "pto", H))).toBe("14p 15p 19p 20p");
    expect(types(entryDays("2027-01-14", "2027-01-15", null, "holiday", H))).toBe("14h 15h");
  });

  test("a day not stored takes the nearest stored day's type and times, the earlier on a tie", () => {
    const stored: DaySpec[] = [{ day: "2027-01-14", type: "ooo", from: "13:00", to: "14:00" }, { day: "2027-01-20", type: "holiday" }];
    const ds = entryDays("2027-01-13", "2027-01-22", stored, "pto", H);
    expect(types(ds)).toBe("13o 14o 15o 19h 20h 21h 22h");
    expect(ds[0]).toEqual({ day: "2027-01-13", type: "ooo", from: "13:00", to: "14:00" });
    // Wed Jan 13 is as far from Mon Jan 11 as from Fri Jan 15: the earlier wins.
    expect(types(entryDays("2027-01-11", "2027-01-15", [{ day: "2027-01-11", type: "pto" }, { day: "2027-01-15", type: "holiday" }], "pto", new Set()))).toBe("11p 12p 13p 14h 15h");
    expect(types(entryDays("2027-01-14", "2027-01-20", [stored[0]!, { day: "2027-01-20", type: "pto" }], "pto", new Set()))).toBe("14o 15o 18p 19p 20p");
  });

  test("moving keeps each day's type; days landing on a weekend drop out", () => {
    const ds = entryDays("2027-01-14", "2027-01-15", [{ day: "2027-01-14", type: "pto" }, { day: "2027-01-15", type: "holiday" }], "pto", H);
    expect(types(entryDays("2027-01-21", "2027-01-22", shiftDays(ds, 7), "pto", H))).toBe("21p 22h");
    expect(types(entryDays("2027-01-15", "2027-01-16", shiftDays(ds, 1), "pto", H))).toBe("15p");
  });

  test("the tally counts whole days and OOO hours", () => {
    expect(tally([{ day: "a", type: "pto" }, { day: "b", type: "holiday" }, { day: "c", type: "ooo", from: "09:00", to: "11:30" }, { day: "d", type: "pto" }]))
      .toEqual({ pto: 2, holiday: 1, oooHours: 2.5 });
  });

  test("bad days say why", () => {
    const work = ["2027-01-14"];
    expect(badDays([{ day: "2027-01-14", type: "ooo", from: "13:00", to: "14:00" }], work)).toBe("");
    expect(badDays("x", work)).toBe("days must be a list");
    expect(badDays([{ day: "2027-01-16", type: "pto" }], work)).toBe("2027-01-16 isn't a working day of this entry");
    expect(badDays([{ day: "2027-01-14", type: "ooo", from: "24:00", to: "24:00" }], work)).toBe("OOO needs a from and a to time, HH:MM in 15-minute steps");
    expect(badDays([{ day: "2027-01-14", type: "holiday", to: "10:00" }], work)).toBe("Holiday is a whole day, with no times");
  });
});
