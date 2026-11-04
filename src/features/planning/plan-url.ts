import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";

import { toWeekStart } from "./calendar";

// /plan 的链接生成（纯函数）。只识别 scope / mode / date 三个参数，
// 绝不带入首页的 q/tag/project/priority/status/sort/undo/focus（FR-024）。

const pad = (n: number) => String(n).padStart(2, "0");

/** 纯日历日加减固定用 UTC 语境的 TZDate，避免宿主时区与夏令时偏移 */
function shiftCalendarDay(day: string, amount: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const shifted = addDays(new TZDate(year, month - 1, date, 0, 0, 0, 0, "UTC"), amount);
  return `${shifted.getFullYear()}-${pad(shifted.getMonth() + 1)}-${pad(shifted.getDate())}`;
}

export function planHref(input: {
  scope?: "day" | "week";
  mode?: "plan" | "review";
  date?: string;
}): string {
  const params = new URLSearchParams();
  params.set("scope", input.scope ?? "day");
  params.set("mode", input.mode ?? "plan");
  if (input.date) params.set("date", input.date);
  return `/plan?${params.toString()}`;
}

/** day：delta 个日历日；week：delta 周（delta * 7 天）并归一到该周周一 */
export function shiftPlanDate(date: string, scope: "day" | "week", delta: number): string {
  const shifted = shiftCalendarDay(date, scope === "week" ? delta * 7 : delta);
  return scope === "week" ? toWeekStart(shifted) : shifted;
}

/** 「今天 / 本周」入口：不带 date，由服务端按用户时区算当天 */
export function todayHref(scope: "day" | "week"): string {
  return planHref({ scope, mode: "plan" });
}
