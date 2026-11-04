import { TZDate } from "@date-fns/tz";
import { addDays, startOfWeek } from "date-fns";

// 计划与回顾的纯日历 / 时区换算，前后端共用（无 server-only、无副作用）。
// 日历日之间的加减一律用 UTC 语境的 TZDate，避免宿主时区或夏令时让 YYYY-MM-DD 偏移；
// 只有 formatLocalDay / localDayRange / weekBounds 使用用户时区。

const pad = (n: number) => String(n).padStart(2, "0");

/** 从 YYYY-MM-DD 取出年月日（调用方已用 planDaySchema 校验） */
function dayParts(day: string): [number, number, number] {
  const [year, month, date] = day.split("-").map(Number);
  return [year, month, date];
}

/** 纯日历日：固定 UTC 语境，不受宿主时区影响 */
function calendarDay(day: string): TZDate {
  const [year, month, date] = dayParts(day);
  return new TZDate(year, month - 1, date, 0, 0, 0, 0, "UTC");
}

/** 取 TZDate 的墙上日历日（UTC 语境下即 UTC 日历日） */
function dayString(date: TZDate): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function nextCalendarDay(day: string): string {
  return dayString(addDays(calendarDay(day), 1));
}

/** 给定时区中某个当地日历日 00:00:00.000 对应的绝对时刻 */
function localMidnight(day: string, timeZone: string): number {
  const [year, month, date] = dayParts(day);
  return new TZDate(year, month - 1, date, 0, 0, 0, 0, timeZone).getTime();
}

/** 该日所在周的周一（周一至周日；跨年周返回上一年度 12 月的周一） */
export function toWeekStart(day: string): string {
  return dayString(startOfWeek(calendarDay(day), { weekStartsOn: 1 }));
}

/** UTC 毫秒 → 用户时区中的当地日历日 */
export function formatLocalDay(instantMs: number, timeZone: string): string {
  return dayString(new TZDate(instantMs, timeZone));
}

/** 当地自然日的半开区间 [start, end)，夏令时日可能为 23 / 25 小时 */
export function localDayRange(day: string, timeZone: string): { start: number; end: number } {
  return {
    start: localMidnight(day, timeZone),
    end: localMidnight(nextCalendarDay(day), timeZone),
  };
}

/** 周一 00:00 → 下周一 00:00 的绝对区间，以及 7 个连续日历日 */
export function weekBounds(
  monday: string,
  timeZone: string,
): { start: number; end: number; days: string[] } {
  const first = calendarDay(monday);
  const days = Array.from({ length: 7 }, (_, index) => dayString(addDays(first, index)));
  return {
    start: localMidnight(monday, timeZone),
    end: localMidnight(dayString(addDays(first, 7)), timeZone),
    days,
  };
}

/**
 * 按完成时刻的当地日历日分桶：days 中的 7 天全部保留（含 0 项空桶），
 * 桶内按完成时刻升序；区间外的行不产生新桶。
 */
export function groupByLocalDay<T>(
  rows: T[],
  completedAtOf: (row: T) => number,
  timeZone: string,
  days: readonly string[],
): Map<string, T[]> {
  const grouped = new Map<string, T[]>(days.map((day): [string, T[]] => [day, []]));
  for (const row of rows) {
    const day = formatLocalDay(completedAtOf(row), timeZone);
    grouped.get(day)?.push(row);
  }
  for (const bucket of grouped.values()) {
    bucket.sort((a, b) => completedAtOf(a) - completedAtOf(b));
  }
  return grouped;
}

/** 周回顾统计：plannedTotal = 0 时不显示百分比 */
export function reviewStats(input: {
  completedTotal: number;
  plannedTotal: number;
  plannedDone: number;
}): {
  completedTotal: number;
  plannedTotal: number;
  plannedDone: number;
  percent: number | null;
} {
  const { completedTotal, plannedTotal, plannedDone } = input;
  return {
    completedTotal,
    plannedTotal,
    plannedDone,
    percent: plannedTotal === 0 ? null : Math.round((plannedDone / plannedTotal) * 100),
  };
}
