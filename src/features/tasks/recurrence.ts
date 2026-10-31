import { TZDate } from "@date-fns/tz";
import { addDays, endOfDay, getDaysInMonth, set } from "date-fns";

// 纯函数：重复规则（FR-024–026、data-model「下一次截止时间」）

export type Frequency = "daily" | "weekly" | "monthly";

export type Rule = {
  frequency: Frequency;
  /** 位掩码：bit0 = 周日 … bit6 = 周六 */
  weekdays: number | null;
  monthDay: number | null;
  /** 创建规则时的用户时区 */
  timezone: string;
};

export function encodeWeekdays(days: number[]): number {
  return days.reduce((mask, day) => mask | (1 << day), 0);
}

export function decodeWeekdays(mask: number | null): number[] {
  if (!mask) return [];
  return [0, 1, 2, 3, 4, 5, 6].filter((day) => mask & (1 << day));
}

/** 某月的第 day 日；该月没有这一天时取当月最后一天（FR-026） */
function clampedDay(year: number, month: number, day: number, timeZone: string): TZDate {
  const first = new TZDate(year, month, 1, timeZone);
  return new TZDate(year, month, Math.min(day, getDaysInMonth(first)), timeZone);
}

/** 从 from 的次日起第一个符合规则的本地日期（0 点） */
function nextDate(rule: Rule, from: TZDate): TZDate {
  const today = new TZDate(from.getFullYear(), from.getMonth(), from.getDate(), rule.timezone);
  switch (rule.frequency) {
    case "daily":
      return addDays(today, 1);
    case "weekly": {
      const days = decodeWeekdays(rule.weekdays);
      for (let offset = 1; offset <= 7; offset++) {
        const date = addDays(today, offset);
        if (days.includes(date.getDay())) return date;
      }
      // 没有选择星期（不应出现）时退化为每周同一天
      return addDays(today, 7);
    }
    case "monthly": {
      const day = rule.monthDay ?? today.getDate();
      // 本月该日还在 from 之后就取本月，否则取下个月
      const thisMonth = clampedDay(today.getFullYear(), today.getMonth(), day, rule.timezone);
      if (thisMonth > today) return thisMonth;
      return clampedDay(today.getFullYear(), today.getMonth() + 1, day, rule.timezone);
    }
  }
}

/**
 * 以完成（或删除）时刻为起点计算下一次截止时间（FR-025）：
 * 日期取起点之后第一个符合规则的日子，钟点取起点的本地钟点（精确到分钟）；
 * 只设日期的任务取当天 23:59:59.999。
 */
export function nextOccurrence(rule: Rule, from: Date, dueHasTime: boolean): Date {
  const local = new TZDate(from, rule.timezone);
  const date = nextDate(rule, local);
  const due = dueHasTime
    ? set(date, {
        hours: local.getHours(),
        minutes: local.getMinutes(),
        seconds: 0,
        milliseconds: 0,
      })
    : endOfDay(date);
  return new Date(due.getTime());
}

const WEEKDAY_NAMES = ["日", "一", "二", "三", "四", "五", "六"];

/** 例：“每天”“每周一、三”“每月 31 日” */
export function describeRule(rule: Pick<Rule, "frequency" | "weekdays" | "monthDay">): string {
  switch (rule.frequency) {
    case "daily":
      return "每天";
    case "weekly": {
      // 按周一到周日的顺序显示
      const days = decodeWeekdays(rule.weekdays).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
      return `每周${days.map((d) => WEEKDAY_NAMES[d]).join("、")}`;
    }
    case "monthly":
      return `每月 ${rule.monthDay} 日`;
  }
}
