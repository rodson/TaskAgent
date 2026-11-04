import { TZDate } from "@date-fns/tz";

// 计划视图的展示文案（纯函数，前后端共用）。日期字符串一律按日历日处理，不做时刻换算。

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const pad = (n: number) => String(n).padStart(2, "0");

function parts(day: string): [number, number, number] {
  const [year, month, date] = day.split("-").map(Number);
  return [year, month, date];
}

/** 用 UTC 语境取星期，避免宿主时区影响日历日 */
export function weekdayLabel(day: string): string {
  const [year, month, date] = parts(day);
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, date)).getUTCDay()];
}

/** 日视图标题：2026年11月4日 周三 */
export function dayTitle(day: string): string {
  const [year, month, date] = parts(day);
  return `${year}年${month}月${date}日 ${weekdayLabel(day)}`;
}

/** 周视图标题：跨年周也带完整年份，如 2026年12月28日 - 2027年1月3日 */
export function rangeLabel(monday: string, sunday: string): string {
  const [year, month, date] = parts(monday);
  const [endYear, endMonth, endDate] = parts(sunday);
  const start = `${year}年${month}月${date}日`;
  const end =
    year === endYear ? `${endMonth}月${endDate}日` : `${endYear}年${endMonth}月${endDate}日`;
  return `${start} - ${end}`;
}

/** 分组标题 / 选项标签：周一 11月2日（与 contracts/ui-plan.md 一致） */
export function shortDayLabel(day: string): string {
  const [, month, date] = parts(day);
  return `${weekdayLabel(day)} ${month}月${date}日`;
}

/** 分组清单的可访问名称：11月2日的任务 */
export function dayListLabel(day: string): string {
  const [, month, date] = parts(day);
  return `${month}月${date}日的任务`;
}

/** 服务端按时区格式化完成时刻（避免水合不一致） */
export function completedAtLabelOf(completedAt: Date, timeZone: string): string {
  const local = new TZDate(completedAt, timeZone);
  return `${pad(local.getHours())}:${pad(local.getMinutes())}`;
}

/**
 * 「计划归属」单选框的传输值 → 契约里的 planScope/planDay/planWeek。
 * 用一个 <select> 承载全部选项，保证无 JS 时也能提交；取值形如
 * none / week:2026-11-02 / day:2026-11-04。
 */
export function parsePlanChoice(
  value: string | undefined,
):
  | { planScope: "none" }
  | { planScope: "day"; planDay: string }
  | { planScope: "week"; planWeek: string }
  | undefined {
  if (!value) return undefined;
  if (value === "none") return { planScope: "none" };
  const [scope, date] = value.split(":");
  if (scope === "day" && date) return { planScope: "day", planDay: date };
  if (scope === "week" && date) return { planScope: "week", planWeek: date };
  return undefined;
}

export type PlanChoice = NonNullable<ReturnType<typeof parsePlanChoice>>;
