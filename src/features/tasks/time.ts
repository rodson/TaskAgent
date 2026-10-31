import { TZDate } from "@date-fns/tz";
import { differenceInCalendarDays, endOfDay } from "date-fns";

// 纯函数：时区内的日期运算与格式化，前后端共用（读取用户时区见 timezone.ts）

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const RELATIVE_DAYS: Record<number, string> = { [-1]: "昨天", 0: "今天", 1: "明天", 2: "后天" };

/** 能否用作时区：以能否构造 Intl.DateTimeFormat 为准（兼容 UTC 等不在 supportedValuesOf 中的别名） */
export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** 给定时刻所在的当地日期的 23:59:59.999（只设日期的截止时间，research R3） */
export function endOfLocalDay(date: Date, timeZone: string): Date {
  return new Date(endOfDay(new TZDate(date, timeZone)).getTime());
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 例：“今天 18:00”“明天”“11月8日 周日 15:05”“2027年1月4日 周一 09:00” */
export function formatDue(dueAt: Date, dueHasTime: boolean, now: Date, timeZone: string): string {
  const due = new TZDate(dueAt, timeZone);
  const today = new TZDate(now, timeZone);
  const days = differenceInCalendarDays(due, today);

  let date = RELATIVE_DAYS[days];
  if (!date) {
    const year = due.getFullYear() === today.getFullYear() ? "" : `${due.getFullYear()}年`;
    date = `${year}${due.getMonth() + 1}月${due.getDate()}日 ${WEEKDAYS[due.getDay()]}`;
  }
  return dueHasTime ? `${date} ${pad(due.getHours())}:${pad(due.getMinutes())}` : date;
}
