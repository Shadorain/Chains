import { expect, test } from "bun:test";
import { wallToUtc } from "./feed";

test("wall-clock times in the server's zone become the right instant, either side of a clock change", () => {
  const at = (d: string, t: string) => new Date(wallToUtc(d, t, "America/New_York")).toISOString();
  expect(at("2027-03-13", "13:00")).toBe("2027-03-13T18:00:00.000Z");
  expect(at("2027-03-15", "13:00")).toBe("2027-03-15T17:00:00.000Z");
  // The morning of the change: 9 AM is already daylight time.
  expect(at("2027-03-14", "09:00")).toBe("2027-03-14T13:00:00.000Z");
  expect(at("2027-11-07", "09:00")).toBe("2027-11-07T14:00:00.000Z");
  expect(at("2027-11-07", "24:00")).toBe("2027-11-08T05:00:00.000Z");
  expect(new Date(wallToUtc("2027-06-01", "13:30", "UTC")).toISOString()).toBe("2027-06-01T13:30:00.000Z");
});
