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

const LOCAL_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** 解析 <input type="datetime-local"> 的值（不含时区），按给定时区换算为绝对时刻；非法返回 null */
export function parseLocalDateTime(value: string, timeZone: string): Date | null {
  const m = value.match(LOCAL_INPUT);
  if (!m) return null;
  const [year, month, day, hours, minutes] = m.slice(1).map(Number);
  const date = new TZDate(year, month - 1, day, hours, minutes, timeZone);
  const valid =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day &&
    date.getHours() === hours &&
    date.getMinutes() === minutes;
  return valid ? new Date(date.getTime()) : null;
}

/** 绝对时刻 → datetime-local 输入框的值（用户时区） */
export function toLocalInputValue(date: Date, timeZone: string): string {
  const local = new TZDate(date, timeZone);
  return `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}T${pad(local.getHours())}:${pad(local.getMinutes())}`;
}

export const isLocalDateTime = (value: string) => LOCAL_INPUT.test(value);

/** 绝对日期（保存前预览用）：“11月2日 周日 15:00”，不同年份带年份 */
export function formatDueAbsolute(dueAt: Date, dueHasTime: boolean, now: Date, timeZone: string) {
  const due = new TZDate(dueAt, timeZone);
  const today = new TZDate(now, timeZone);
  const year = due.getFullYear() === today.getFullYear() ? "" : `${due.getFullYear()}年`;
  const date = `${year}${due.getMonth() + 1}月${due.getDate()}日 ${WEEKDAYS[due.getDay()]}`;
  return dueHasTime ? `${date} ${pad(due.getHours())}:${pad(due.getMinutes())}` : date;
}

/** 浏览器当前时区（仅在客户端事件处理中使用） */
export function browserTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** 只设日期的截止时间预填到文本框：“2026年11月5日”（解析器按原样取用，不会顺延到明年） */
export function toDueDateText(dueAt: Date, timeZone: string): string {
  const local = new TZDate(dueAt, timeZone);
  return `${local.getFullYear()}年${local.getMonth() + 1}月${local.getDate()}日`;
}
