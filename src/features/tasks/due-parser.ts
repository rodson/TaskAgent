import { TZDate } from "@date-fns/tz";
import { addDays, addHours, addMinutes, endOfDay, set, startOfDay } from "date-fns";

// 纯函数：中文相对时间解析（FR-019、research R4），前后端共用。
// 支持“日期部分 + 可选钟点部分”的组合，或单独的钟点、“N 小时后 / N 分钟后”。

export type DueParseResult =
  { ok: true; dueAt: Date; hasTime: boolean } | { ok: false; examples: string[] };

export const DUE_EXAMPLES = ["明天下午3点", "3天后", "下周一 9:00", "11月5日 14:00", "2小时后"];

const FAIL: DueParseResult = { ok: false, examples: DUE_EXAMPLES };

const CN_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

/** 阿拉伯数字或 0–99 的中文数字（如“十”“二十一”“三十”） */
function parseNumber(text: string): number | null {
  if (/^\d+$/.test(text)) return Number(text);
  if (!/^[零〇一二两三四五六七八九十]+$/.test(text)) return null;
  const ten = text.indexOf("十");
  if (ten === -1) return text.length === 1 ? CN_DIGITS[text] : null;
  if (ten > 1) return null;
  const tens = ten === 0 ? 1 : CN_DIGITS[text[0]];
  const rest = text.slice(ten + 1);
  if (rest.length > 1) return null;
  const ones = rest === "" ? 0 : CN_DIGITS[rest];
  if (tens === undefined || ones === undefined) return null;
  return tens * 10 + ones;
}

const NUM = "(\\d+|[零〇一二两三四五六七八九十]+)";
const WEEKDAY_INDEX: Record<string, number> = {
  一: 0,
  二: 1,
  三: 2,
  四: 3,
  五: 4,
  六: 5,
  日: 6,
  天: 6,
};

/** 统一全角数字与标点、去掉空白 */
function normalize(text: string): string {
  return text
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/：/g, ":")
    .replace(/／/g, "/")
    .replace(/\s+/g, "");
}

type DateMatch = { date: TZDate; rest: string };

/** 本地日期 y-m-d 的 0 点；日期不存在（如 2 月 30 日）返回 null */
function localDate(year: number, month: number, day: number, timeZone: string): TZDate | null {
  const date = new TZDate(year, month - 1, day, timeZone);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
}

function parseDatePart(text: string, today: TZDate): DateMatch | null | "invalid" {
  let m: RegExpMatchArray | null;

  if ((m = text.match(/^今晚/))) return { date: today, rest: `晚上${text.slice(2)}` };

  if ((m = text.match(/^(大后天|后天|明天|今天)/))) {
    const offset = { 今天: 0, 明天: 1, 后天: 2, 大后天: 3 }[m[1] as "今天"];
    return { date: addDays(today, offset), rest: text.slice(m[0].length) };
  }

  if ((m = text.match(new RegExp(`^${NUM}个?(?:天|日)后`)))) {
    const n = parseNumber(m[1]);
    return n === null ? "invalid" : { date: addDays(today, n), rest: text.slice(m[0].length) };
  }

  if ((m = text.match(new RegExp(`^${NUM}个?(?:周|星期|礼拜)后`)))) {
    const n = parseNumber(m[1]);
    return n === null ? "invalid" : { date: addDays(today, n * 7), rest: text.slice(m[0].length) };
  }

  // 一周从周一开始
  const mondayOffset = (today.getDay() + 6) % 7;
  if ((m = text.match(/^下个?(?:周|星期|礼拜)(.)/))) {
    const index = WEEKDAY_INDEX[m[1]];
    if (index === undefined) return "invalid";
    return { date: addDays(today, 7 - mondayOffset + index), rest: text.slice(m[0].length) };
  }

  if ((m = text.match(/^(?:周|星期|礼拜)(.)/))) {
    const index = WEEKDAY_INDEX[m[1]];
    if (index === undefined) return "invalid";
    // 本周还没过就取本周，否则取下周
    const diff = index - mondayOffset;
    return { date: addDays(today, diff >= 0 ? diff : diff + 7), rest: text.slice(m[0].length) };
  }

  // 带年份的日期按原样取用（详情页预填只有日期的截止时间时使用）
  if ((m = text.match(new RegExp(`^(\\d{4})年${NUM}月${NUM}(?:日|号)`)))) {
    const month = parseNumber(m[2]);
    const day = parseNumber(m[3]);
    if (month === null || day === null) return "invalid";
    const date = localDate(Number(m[1]), month, day, today.timeZone!);
    return date ? { date, rest: text.slice(m[0].length) } : "invalid";
  }

  if (
    (m = text.match(new RegExp(`^${NUM}月${NUM}(?:日|号)`))) ||
    (m = text.match(/^(\d{1,2})\/(\d{1,2})/))
  ) {
    const month = parseNumber(m[1]);
    const day = parseNumber(m[2]);
    if (month === null || day === null) return "invalid";
    const tz = today.timeZone!;
    // 今年已过的日期取明年
    let date = localDate(today.getFullYear(), month, day, tz);
    if (date && date < today) date = localDate(today.getFullYear() + 1, month, day, tz);
    return date ? { date, rest: text.slice(m[0].length) } : "invalid";
  }

  return null;
}

const PERIODS = "上午|早上|早晨|中午|下午|晚上|傍晚|凌晨";

/** 钟点部分：“下午3点半”“7点15分”“14:30”；返回 24 小时制，非法返回 null */
function parseTimePart(text: string): { hours: number; minutes: number } | null {
  let m = text.match(new RegExp(`^(${PERIODS})?${NUM}(?:点|时)(?:(半|整)|${NUM}分?)?$`));
  let period: string | undefined;
  let hours: number | null;
  let minutes: number | null;
  if (m) {
    period = m[1];
    hours = parseNumber(m[2]);
    minutes = m[3] === "半" ? 30 : m[4] ? parseNumber(m[4]) : 0;
  } else if ((m = text.match(new RegExp(`^(${PERIODS})?(\\d{1,2}):(\\d{2})$`)))) {
    period = m[1];
    hours = Number(m[2]);
    minutes = Number(m[3]);
  } else {
    return null;
  }
  if (hours === null || minutes === null || minutes > 59) return null;

  if (period && ["下午", "晚上", "傍晚"].includes(period) && hours >= 1 && hours <= 11) hours += 12;
  else if (period === "中午" && hours >= 1 && hours <= 2) hours += 12;
  else if (period === "凌晨" && hours === 12) hours = 0;
  if (hours > 23) return null;
  return { hours, minutes };
}

const atTime = (date: TZDate, time: { hours: number; minutes: number }) =>
  set(date, { ...time, seconds: 0, milliseconds: 0 });

const result = (date: TZDate, hasTime: boolean): DueParseResult => ({
  ok: true,
  dueAt: new Date((hasTime ? date : endOfDay(date)).getTime()),
  hasTime,
});

export function parseDueText(input: string, now: Date, timeZone: string): DueParseResult {
  const text = normalize(input);
  if (!text) return FAIL;

  const current = new TZDate(now, timeZone);
  let m: RegExpMatchArray | null;

  // N 小时后 / N 分钟后：以当前时刻为起点
  if ((m = text.match(new RegExp(`^${NUM}个?(?:小时|钟头)后$`)))) {
    const n = parseNumber(m[1]);
    return n === null ? FAIL : result(addHours(current, n), true);
  }
  if ((m = text.match(new RegExp(`^${NUM}分钟后$`)))) {
    const n = parseNumber(m[1]);
    return n === null ? FAIL : result(addMinutes(current, n), true);
  }

  const today = startOfDay(current);
  const datePart = parseDatePart(text, today);
  if (datePart === "invalid") return FAIL;

  if (datePart) {
    if (!datePart.rest) return result(datePart.date, false);
    const time = parseTimePart(datePart.rest);
    return time ? result(atTime(datePart.date, time), true) : FAIL;
  }

  // 只有钟点：今天该时刻；已过（含正好等于现在）则取明天
  const time = parseTimePart(text);
  if (!time) return FAIL;
  const todayAt = atTime(today, time);
  return result(todayAt <= current ? addDays(todayAt, 1) : todayAt, true);
}
