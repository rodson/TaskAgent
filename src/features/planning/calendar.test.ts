import { describe, expect, it, vi } from "vitest";

import {
  formatLocalDay,
  groupByLocalDay,
  localDayRange,
  reviewStats,
  toWeekStart,
  weekBounds,
} from "./calendar";

const SH = "Asia/Shanghai";
const NY = "America/New_York";
const at = (iso: string) => Date.parse(iso);
const hours = (ms: number) => ms / 3_600_000;

describe("toWeekStart", () => {
  it("returns Monday for any day of a Monday–Sunday week", () => {
    expect(toWeekStart("2026-11-02")).toBe("2026-11-02");
    expect(toWeekStart("2026-11-04")).toBe("2026-11-02");
    expect(toWeekStart("2026-11-08")).toBe("2026-11-02");
  });

  it("returns December Monday for a week that crosses the year boundary", () => {
    expect(toWeekStart("2027-01-01")).toBe("2026-12-28");
    expect(toWeekStart("2027-01-03")).toBe("2026-12-28");
    expect(toWeekStart("2026-12-31")).toBe("2026-12-28");
    expect(toWeekStart("2026-12-28")).toBe("2026-12-28");
  });

  it("handles leap days and month boundaries", () => {
    expect(toWeekStart("2028-02-29")).toBe("2028-02-28");
    expect(toWeekStart("2026-03-01")).toBe("2026-02-23");
  });

  it("does not depend on the host time zone (calendar math is UTC)", () => {
    const expected = toWeekStart("2027-01-01");
    vi.stubEnv("TZ", "Pacific/Kiritimati");
    try {
      expect(toWeekStart("2027-01-01")).toBe(expected);
      expect(toWeekStart("2026-11-08")).toBe("2026-11-02");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("formatLocalDay", () => {
  it("uses the given time zone, not the host or UTC date", () => {
    const instant = at("2026-11-01T02:00:00.000Z");
    expect(formatLocalDay(instant, SH)).toBe("2026-11-01");
    expect(formatLocalDay(instant, NY)).toBe("2026-10-31");
    expect(formatLocalDay(instant, "UTC")).toBe("2026-11-01");
  });

  it("formats the local midnight boundary and the epoch", () => {
    expect(formatLocalDay(at("2026-11-04T16:00:00.000Z"), SH)).toBe("2026-11-05");
    expect(formatLocalDay(at("2026-11-04T16:00:00.000Z"), NY)).toBe("2026-11-04");
    expect(formatLocalDay(0, SH)).toBe("1970-01-01");
    expect(formatLocalDay(0, NY)).toBe("1969-12-31");
  });
});

describe("localDayRange", () => {
  it("returns local 00:00 to next local 00:00 in a fixed-offset zone", () => {
    expect(localDayRange("2026-11-04", SH)).toEqual({
      start: at("2026-11-03T16:00:00.000Z"),
      end: at("2026-11-04T16:00:00.000Z"),
    });
    expect(localDayRange("2026-11-04", "UTC")).toEqual({
      start: at("2026-11-04T00:00:00.000Z"),
      end: at("2026-11-05T00:00:00.000Z"),
    });
    expect(hours(localDayRange("2026-11-04", SH).end - localDayRange("2026-11-04", SH).start)).toBe(
      24,
    );
  });

  it("is 23 hours on the DST spring-forward day", () => {
    const range = localDayRange("2026-03-08", NY);
    expect(range).toEqual({
      start: at("2026-03-08T05:00:00.000Z"),
      end: at("2026-03-09T04:00:00.000Z"),
    });
    expect(hours(range.end - range.start)).toBe(23);
  });

  it("is 25 hours on the DST fall-back day", () => {
    const range = localDayRange("2026-11-01", NY);
    expect(range).toEqual({
      start: at("2026-11-01T04:00:00.000Z"),
      end: at("2026-11-02T05:00:00.000Z"),
    });
    expect(hours(range.end - range.start)).toBe(25);
  });

  it("is a half-open [start, end) interval that lines up with the next day", () => {
    const range = localDayRange("2026-11-01", NY);
    expect(formatLocalDay(range.start, NY)).toBe("2026-11-01");
    expect(formatLocalDay(range.end - 1, NY)).toBe("2026-11-01");
    expect(formatLocalDay(range.end, NY)).toBe("2026-11-02");
    expect(range.end).toBe(localDayRange("2026-11-02", NY).start);
  });

  it("handles the last day of the year", () => {
    expect(localDayRange("2026-12-31", SH)).toEqual({
      start: at("2026-12-30T16:00:00.000Z"),
      end: at("2026-12-31T16:00:00.000Z"),
    });
  });
});

describe("weekBounds", () => {
  it("returns Monday 00:00 to next Monday 00:00 plus 7 consecutive days", () => {
    expect(weekBounds("2026-11-02", SH)).toEqual({
      start: at("2026-11-01T16:00:00.000Z"),
      end: at("2026-11-08T16:00:00.000Z"),
      days: [
        "2026-11-02",
        "2026-11-03",
        "2026-11-04",
        "2026-11-05",
        "2026-11-06",
        "2026-11-07",
        "2026-11-08",
      ],
    });
    expect(hours(weekBounds("2026-11-02", SH).end - weekBounds("2026-11-02", SH).start)).toBe(168);
    expect(weekBounds("2026-11-02", SH).start).toBe(localDayRange("2026-11-02", SH).start);
  });

  it("returns 7 days spanning a year boundary", () => {
    expect(weekBounds("2026-12-28", SH)).toEqual({
      start: at("2026-12-27T16:00:00.000Z"),
      end: at("2027-01-03T16:00:00.000Z"),
      days: [
        "2026-12-28",
        "2026-12-29",
        "2026-12-30",
        "2026-12-31",
        "2027-01-01",
        "2027-01-02",
        "2027-01-03",
      ],
    });
  });

  it("accounts for DST weeks (167 / 169 hours) instead of assuming 7 × 24", () => {
    const spring = weekBounds("2026-03-02", NY);
    expect(spring.days).toContain("2026-03-08");
    expect(spring.start).toBe(at("2026-03-02T05:00:00.000Z"));
    expect(spring.end).toBe(at("2026-03-09T04:00:00.000Z"));
    expect(hours(spring.end - spring.start)).toBe(167);

    const fall = weekBounds("2026-10-26", NY);
    expect(fall.days).toContain("2026-11-01");
    expect(fall.start).toBe(at("2026-10-26T04:00:00.000Z"));
    expect(fall.end).toBe(at("2026-11-02T05:00:00.000Z"));
    expect(hours(fall.end - fall.start)).toBe(169);
  });
});

describe("groupByLocalDay", () => {
  const days = weekBounds("2026-11-02", SH).days;
  type Row = { id: string; completedAt: number };
  const row = (id: string, iso: string): Row => ({ id, completedAt: at(iso) });
  const ids = (rows: Row[] | undefined) => (rows ?? []).map((r) => r.id);

  it("keeps all 7 buckets (including empty ones) and sorts each bucket by completion time", () => {
    const a = row("a", "2026-11-01T18:00:00.000Z"); // 11-02 02:00 SH
    const b = row("b", "2026-11-02T03:00:00.000Z"); // 11-02 11:00 SH
    const c = row("c", "2026-11-05T02:00:00.000Z"); // 11-05 10:00 SH
    const d = row("d", "2026-11-08T15:59:59.000Z"); // 11-08 23:59:59 SH
    const outside = row("outside", "2026-11-08T16:00:00.000Z"); // 11-09 00:00 SH

    const grouped = groupByLocalDay([c, a, d, outside, b], (r) => r.completedAt, SH, days);

    expect([...grouped.keys()]).toEqual(days);
    expect(grouped.size).toBe(7);
    expect(ids(grouped.get("2026-11-02"))).toEqual(["a", "b"]);
    expect(ids(grouped.get("2026-11-03"))).toEqual([]);
    expect(ids(grouped.get("2026-11-04"))).toEqual([]);
    expect(ids(grouped.get("2026-11-05"))).toEqual(["c"]);
    expect(ids(grouped.get("2026-11-08"))).toEqual(["d"]);
    expect(ids(grouped.get("2026-11-07"))).toEqual([]);
    expect(grouped.has("2026-11-09")).toBe(false);
  });

  it("returns 7 empty buckets for no rows", () => {
    const grouped = groupByLocalDay<Row>([], (r) => r.completedAt, SH, days);
    expect([...grouped.keys()]).toEqual(days);
    expect([...grouped.values()].every((bucket) => bucket.length === 0)).toBe(true);
  });

  it("buckets both ends of a 25-hour DST day into the same local day", () => {
    const week = weekBounds("2026-10-26", NY).days;
    const first = row("first", "2026-11-01T04:00:00.000Z"); // 00:00 EDT
    const last = row("last", "2026-11-02T04:30:00.000Z"); // 23:30 EST
    const grouped = groupByLocalDay([last, first], (r) => r.completedAt, NY, week);
    expect(ids(grouped.get("2026-11-01"))).toEqual(["first", "last"]);
    expect(ids(grouped.get("2026-11-02"))).toEqual([]);
  });
});

describe("reviewStats", () => {
  it("rounds the percentage with Math.round and keeps all totals", () => {
    expect(reviewStats({ completedTotal: 9, plannedTotal: 3, plannedDone: 2 })).toEqual({
      completedTotal: 9,
      plannedTotal: 3,
      plannedDone: 2,
      percent: 67,
    });
    expect(reviewStats({ completedTotal: 5, plannedTotal: 8, plannedDone: 1 }).percent).toBe(13);
    expect(reviewStats({ completedTotal: 2, plannedTotal: 4, plannedDone: 2 }).percent).toBe(50);
    expect(reviewStats({ completedTotal: 0, plannedTotal: 4, plannedDone: 0 }).percent).toBe(0);
  });

  it("returns null percent when plannedTotal is 0", () => {
    expect(reviewStats({ completedTotal: 7, plannedTotal: 0, plannedDone: 0 })).toEqual({
      completedTotal: 7,
      plannedTotal: 0,
      plannedDone: 0,
      percent: null,
    });
  });
});
