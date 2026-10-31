import { describe, expect, it } from "vitest";

import { decodeWeekdays, encodeWeekdays, nextOccurrence, type Rule } from "./recurrence";

const SH = "Asia/Shanghai";
const sh = (local: string) => new Date(`${local}+08:00`);

const daily: Rule = { frequency: "daily", weekdays: null, monthDay: null, timezone: SH };
const weekly = (...days: number[]): Rule => ({
  frequency: "weekly",
  weekdays: encodeWeekdays(days),
  monthDay: null,
  timezone: SH,
});
const monthly = (monthDay: number, timezone = SH): Rule => ({
  frequency: "monthly",
  weekdays: null,
  monthDay,
  timezone,
});

describe("nextOccurrence", () => {
  it("US4-1: weekly on Monday, completed Monday 08:30 → next Monday 08:30", () => {
    expect(nextOccurrence(weekly(1), sh("2026-11-02T08:30"), true)).toEqual(sh("2026-11-09T08:30"));
  });

  it("US4-2: daily, completed late at 15:00 → tomorrow 15:00, never in the past", () => {
    expect(nextOccurrence(daily, sh("2026-11-01T15:00"), true)).toEqual(sh("2026-11-02T15:00"));
  });

  it("US4-3: monthly on the 31st falls on the last day of shorter months", () => {
    expect(nextOccurrence(monthly(31), sh("2026-10-31T10:00"), true)).toEqual(
      sh("2026-11-30T10:00"),
    );
    expect(nextOccurrence(monthly(31), sh("2027-01-31T10:00"), true)).toEqual(
      sh("2027-02-28T10:00"),
    );
    expect(nextOccurrence(monthly(31), sh("2028-01-31T10:00"), true)).toEqual(
      sh("2028-02-29T10:00"),
    );
  });

  it("picks the next selected weekday", () => {
    const monWedFri = weekly(1, 3, 5);
    expect(nextOccurrence(monWedFri, sh("2026-11-02T09:00"), true)).toEqual(sh("2026-11-04T09:00"));
    expect(nextOccurrence(monWedFri, sh("2026-11-06T09:00"), true)).toEqual(sh("2026-11-09T09:00"));
    expect(nextOccurrence(monWedFri, sh("2026-11-07T09:00"), true)).toEqual(sh("2026-11-09T09:00"));
    // 只选了周日
    expect(nextOccurrence(weekly(0), sh("2026-11-01T09:00"), true)).toEqual(sh("2026-11-08T09:00"));
  });

  it("uses this month when the day is still ahead, otherwise next month", () => {
    expect(nextOccurrence(monthly(15), sh("2026-11-10T09:00"), true)).toEqual(
      sh("2026-11-15T09:00"),
    );
    expect(nextOccurrence(monthly(15), sh("2026-11-15T09:00"), true)).toEqual(
      sh("2026-12-15T09:00"),
    );
    expect(nextOccurrence(monthly(15), sh("2026-11-20T09:00"), true)).toEqual(
      sh("2026-12-15T09:00"),
    );
  });

  it("crosses into the next year", () => {
    expect(nextOccurrence(daily, sh("2026-12-31T22:00"), true)).toEqual(sh("2027-01-01T22:00"));
    expect(nextOccurrence(monthly(5), sh("2026-12-20T08:00"), true)).toEqual(
      sh("2027-01-05T08:00"),
    );
  });

  it("uses the end of the local day for date-only tasks", () => {
    expect(nextOccurrence(daily, sh("2026-11-01T15:20"), false)).toEqual(
      sh("2026-11-02T23:59:59.999"),
    );
  });

  it("keeps the wall-clock time across a daylight saving switch", () => {
    const ny: Rule = { ...daily, timezone: "America/New_York" };
    // 2026-03-07 09:00 EST → 2026-03-08 09:00 EDT
    expect(nextOccurrence(ny, new Date("2026-03-07T14:00:00Z"), true)).toEqual(
      new Date("2026-03-08T13:00:00Z"),
    );
  });

  it("drops seconds from the completion time", () => {
    expect(nextOccurrence(daily, new Date("2026-11-01T07:00:42.123Z"), true)).toEqual(
      sh("2026-11-02T15:00"),
    );
  });
});

describe("weekday bitmask", () => {
  it("encodes bit0 = Sunday … bit6 = Saturday", () => {
    expect(encodeWeekdays([1, 3])).toBe(0b1010);
    expect(encodeWeekdays([0, 6])).toBe(0b1000001);
    expect(encodeWeekdays([])).toBe(0);
  });

  it("decodes back to sorted days", () => {
    expect(decodeWeekdays(0b1010)).toEqual([1, 3]);
    expect(decodeWeekdays(null)).toEqual([]);
  });
});
