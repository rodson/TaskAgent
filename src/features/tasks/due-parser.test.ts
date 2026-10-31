import { describe, expect, it } from "vitest";

import { parseDueText } from "./due-parser";

const SH = "Asia/Shanghai";
// 2026-11-01（周日）10:00 上海时间；本周为 10-26（周一）至 11-01（周日）
const now = new Date("2026-11-01T02:00:00Z");

/** 上海时间 → ISO（UTC） */
const sh = (local: string) => new Date(`${local}+08:00`).toISOString();
/** 只设日期：当地当天 23:59:59.999 */
const day = (date: string) => sh(`${date}T23:59:59.999`);

describe("parseDueText — dates only", () => {
  it.each([
    ["今天", "2026-11-01"],
    ["明天", "2026-11-02"],
    ["后天", "2026-11-03"],
    ["大后天", "2026-11-04"],
    ["3天后", "2026-11-04"],
    ["三天后", "2026-11-04"],
    ["两天后", "2026-11-03"],
    ["十天后", "2026-11-11"],
    ["二十一天后", "2026-11-22"],
    ["三十一天后", "2026-12-02"],
    ["2周后", "2026-11-15"],
    ["一周后", "2026-11-08"],
    ["下周一", "2026-11-02"],
    ["下周三", "2026-11-04"],
    ["下周日", "2026-11-08"],
    ["下星期五", "2026-11-06"],
    // 本周还没过取本周，否则取下周
    ["周日", "2026-11-01"],
    ["周三", "2026-11-04"],
    ["星期一", "2026-11-02"],
    ["11月5日", "2026-11-05"],
    ["11月5号", "2026-11-05"],
    ["11/5", "2026-11-05"],
    ["十一月五日", "2026-11-05"],
    // 今年已过的日期取明年
    ["1月3日", "2027-01-03"],
    // 带年份时按原样取用，包括已过的日期
    ["2026年1月3日", "2026-01-03"],
    ["2027年2月1号", "2027-02-01"],
  ])("%s → %s（只设日期）", (text, date) => {
    expect(parseDueText(text, now, SH)).toEqual({
      ok: true,
      dueAt: new Date(day(date)),
      hasTime: false,
    });
  });
});

describe("parseDueText — times", () => {
  it.each([
    ["2小时后", "2026-11-01T12:00"],
    ["两个小时后", "2026-11-01T12:00"],
    ["30分钟后", "2026-11-01T10:30"],
    ["下午3点", "2026-11-01T15:00"],
    ["晚上8点半", "2026-11-01T20:30"],
    ["中午12点", "2026-11-01T12:00"],
    ["14:30", "2026-11-01T14:30"],
    ["14：30", "2026-11-01T14:30"],
    // 只有钟点且已过（含正好等于现在）→ 明天
    ["上午9点", "2026-11-02T09:00"],
    ["早上7点15分", "2026-11-02T07:15"],
    ["9点", "2026-11-02T09:00"],
    ["10点", "2026-11-02T10:00"],
    ["明天下午3点", "2026-11-02T15:00"],
    ["明天 下午 3 点", "2026-11-02T15:00"],
    ["3天后上午10点", "2026-11-04T10:00"],
    ["后天晚上9点", "2026-11-03T21:00"],
    ["下周一 9:00", "2026-11-02T09:00"],
    ["11月5日14:00", "2026-11-05T14:00"],
    ["今天晚上十点", "2026-11-01T22:00"],
    // 日期 + 钟点时即使已过也不顺延（用于补录）
    ["今天上午9点", "2026-11-01T09:00"],
  ])("%s → %s", (text, local) => {
    expect(parseDueText(text, now, SH)).toEqual({
      ok: true,
      dueAt: new Date(sh(`${local}:00`)),
      hasTime: true,
    });
  });
});

describe("parseDueText — unrecognised input", () => {
  it.each([
    "过阵子",
    "",
    "   ",
    "明天下午25点",
    "13月1日",
    "2月30日",
    "2027年2月29日",
    "下周八",
    "14:75",
    "abc",
  ])("%j is rejected with examples", (text) => {
    const result = parseDueText(text, now, SH);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.examples.length).toBeGreaterThan(0);
  });
});

describe("parseDueText — time zones", () => {
  it("uses the given time zone across a daylight saving switch", () => {
    // 纽约 2026-03-07（周六）12:00 EST；次日开始夏令时
    const nyNow = new Date("2026-03-07T17:00:00Z");
    expect(parseDueText("明天下午3点", nyNow, "America/New_York")).toEqual({
      ok: true,
      dueAt: new Date("2026-03-08T19:00:00Z"),
      hasTime: true,
    });
    expect(parseDueText("明天", nyNow, "America/New_York")).toEqual({
      ok: true,
      dueAt: new Date("2026-03-09T03:59:59.999Z"),
      hasTime: false,
    });
  });
});
