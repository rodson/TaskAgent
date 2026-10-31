import { describe, expect, it } from "vitest";

import {
  endOfLocalDay,
  formatDue,
  formatDueAbsolute,
  isValidTimeZone,
  parseLocalDateTime,
  toLocalInputValue,
} from "./time";

const SH = "Asia/Shanghai";
const NY = "America/New_York";
// 2026-11-01（周日）10:00 上海时间
const now = new Date("2026-11-01T02:00:00Z");

describe("formatDue", () => {
  it("formats today and tomorrow with a time", () => {
    expect(formatDue(new Date("2026-11-01T10:00:00Z"), true, now, SH)).toBe("今天 18:00");
    expect(formatDue(new Date("2026-11-02T07:00:00Z"), true, now, SH)).toBe("明天 15:00");
    expect(formatDue(new Date("2026-10-31T07:00:00Z"), true, now, SH)).toBe("昨天 15:00");
  });

  it("formats other days with month, day and weekday", () => {
    expect(formatDue(new Date("2026-11-08T07:05:00Z"), true, now, SH)).toBe("11月8日 周日 15:05");
  });

  it("includes the year when it differs", () => {
    expect(formatDue(new Date("2027-01-04T01:00:00Z"), true, now, SH)).toBe(
      "2027年1月4日 周一 09:00",
    );
  });

  it("omits the time for date-only deadlines", () => {
    const due = endOfLocalDay(new Date("2026-11-02T04:00:00Z"), SH);
    expect(formatDue(due, false, now, SH)).toBe("明天");
  });

  it("uses the given time zone", () => {
    // 同一时刻在纽约是 10 月 31 日（周六）22:00
    expect(formatDue(now, true, now, NY)).toBe("今天 22:00");
    expect(formatDue(new Date("2026-11-02T07:00:00Z"), true, now, NY)).toBe("后天 02:00");
    expect(formatDue(new Date("2026-11-03T07:00:00Z"), true, now, NY)).toBe("11月3日 周二 02:00");
  });
});

describe("isValidTimeZone", () => {
  it("accepts IANA names and UTC", () => {
    expect(isValidTimeZone(SH)).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
    expect(isValidTimeZone("'; drop table tasks")).toBe(false);
  });
});

describe("endOfLocalDay", () => {
  it("returns 23:59:59.999 local time", () => {
    expect(endOfLocalDay(new Date("2026-11-01T20:00:00Z"), SH).toISOString()).toBe(
      "2026-11-02T15:59:59.999Z",
    );
  });

  it("handles the daylight saving switch day", () => {
    // 2026-11-01 是纽约夏令时结束日，当天 23:59:59.999 为 EST（UTC-5）
    expect(endOfLocalDay(new Date("2026-11-01T12:00:00Z"), NY).toISOString()).toBe(
      "2026-11-02T04:59:59.999Z",
    );
    // 2026-03-08 是夏令时开始日，当天结束时为 EDT（UTC-4）
    expect(endOfLocalDay(new Date("2026-03-08T12:00:00Z"), NY).toISOString()).toBe(
      "2026-03-09T03:59:59.999Z",
    );
  });
});

describe("local date-time inputs", () => {
  it("parses datetime-local values in the given time zone", () => {
    expect(parseLocalDateTime("2026-11-05T14:00", SH)?.toISOString()).toBe(
      "2026-11-05T06:00:00.000Z",
    );
    expect(parseLocalDateTime("2026-03-08T15:00", NY)?.toISOString()).toBe(
      "2026-03-08T19:00:00.000Z",
    );
  });

  it("rejects malformed or non-existent values", () => {
    expect(parseLocalDateTime("2026-02-30T10:00", SH)).toBeNull();
    expect(parseLocalDateTime("tomorrow", SH)).toBeNull();
  });

  it("formats a moment back into a datetime-local value", () => {
    expect(toLocalInputValue(new Date("2026-11-05T06:00:00Z"), SH)).toBe("2026-11-05T14:00");
  });
});

describe("formatDueAbsolute", () => {
  it("formats month, day, weekday and time", () => {
    expect(formatDueAbsolute(new Date("2026-11-02T07:00:00Z"), true, now, SH)).toBe(
      "11月2日 周一 15:00",
    );
    expect(formatDueAbsolute(new Date("2027-01-04T01:00:00Z"), false, now, SH)).toBe(
      "2027年1月4日 周一",
    );
  });
});
