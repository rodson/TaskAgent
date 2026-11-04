import { z } from "zod";

import { toWeekStart } from "./calendar";

// 计划归属的共用校验（前后端共用，无 server-only）。
// 参考 tasks/validation.ts 的容错风格：非法 URL 值静默忽略、未知参数丢弃。

/** YYYY-MM-DD，且必须是真实存在的日历日（含闰年规则） */
export const planDaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式不正确")
  .refine(isRealCalendarDay, "日期不存在");

function isRealCalendarDay(value: string): boolean {
  const [year, month, day] = value.split("-").map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  // 纯算术校验（含闰年）：不构造 Date/TZDate，避免在预渲染中产生不稳定值
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1];
}

/** 计划周必须是某个周一（跨年周归到 12 月的那个周一） */
export const planWeekSchema = planDaySchema.refine(
  (value) => toWeekStart(value) === value,
  "计划周必须是周一",
);

export const planScopeSchema = z.enum(["day", "week", "none"]);
export type PlanScope = z.infer<typeof planScopeSchema>;

/** 与首页的多值参数一样，只取第一个值 */
const first = (value: unknown): unknown => (Array.isArray(value) ? value[0] : value);

/**
 * /plan 的 URL 参数（FR-024）：scope 默认 day、mode 默认 plan、date 为合法日历日；
 * 非法值按未设置处理，未知参数（focus/q/tag/…）一律丢弃。
 * date 缺省时由服务端按 tz 算出「今天」；scope=week 的归一到周一由调用方完成。
 */
export const planQuerySchema = z.object({
  scope: z
    .unknown()
    .optional()
    .transform((value): "day" | "week" => {
      const scope = first(value);
      return scope === "day" || scope === "week" ? scope : "day";
    }),
  mode: z
    .unknown()
    .optional()
    .transform((value): "plan" | "review" => {
      const mode = first(value);
      return mode === "plan" || mode === "review" ? mode : "plan";
    }),
  date: z
    .unknown()
    .optional()
    .transform((value): string | undefined => {
      const date = first(value);
      return typeof date === "string" && planDaySchema.safeParse(date).success ? date : undefined;
    }),
});

export type PlanQuery = z.infer<typeof planQuerySchema>;

/** 表单空串按未设置处理；所有文本字段先 trim */
const blankToUndefined = (value: unknown): unknown => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

const optionalPlanDay = z.preprocess(blankToUndefined, planDaySchema.optional());
const optionalPlanWeek = z.preprocess(blankToUndefined, planWeekSchema.optional());

/**
 * 写操作的计划字段：day 必须有 planDay，week 必须有合法 planWeek，none 两者都不得带。
 * 客户端若附带冗余的另一列，必须与 toWeekStart 推导结果一致；服务端永远用
 * derivePlanWeek 重算，不信任客户端给出的周归属。
 */
export const taskPlanSchema = z
  .object({
    planScope: planScopeSchema,
    planDay: optionalPlanDay,
    planWeek: optionalPlanWeek,
  })
  .superRefine((plan, ctx) => {
    const issue = (path: "planDay" | "planWeek", message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });

    switch (plan.planScope) {
      case "day":
        if (!plan.planDay) issue("planDay", "请选择计划日期");
        else if (plan.planWeek !== undefined && plan.planWeek !== toWeekStart(plan.planDay)) {
          issue("planWeek", "计划周与计划日期不一致");
        }
        break;
      case "week":
        if (!plan.planWeek) issue("planWeek", "请选择计划周");
        else if (plan.planDay !== undefined && toWeekStart(plan.planDay) !== plan.planWeek) {
          issue("planDay", "计划日期与计划周不一致");
        }
        break;
      case "none":
        if (plan.planDay !== undefined) issue("planDay", "清除计划时不得指定日期");
        if (plan.planWeek !== undefined) issue("planWeek", "清除计划时不得指定周");
        break;
    }

    // 不变式复核：plan_day 非空时，plan_week 必须等于 toWeekStart(plan_day)
    const derived = derivePlanWeek(plan);
    if (derived.planDay !== null && derived.planWeek !== toWeekStart(derived.planDay)) {
      issue("planWeek", "计划周与计划日期不一致");
    }
  });

export type TaskPlan = z.infer<typeof taskPlanSchema>;

/** 把校验通过的输入归一为 tasks.plan_day / tasks.plan_week 两列取值 */
export function derivePlanWeek(plan: {
  planScope: PlanScope;
  planDay?: string;
  planWeek?: string;
}): { planDay: string | null; planWeek: string | null } {
  switch (plan.planScope) {
    case "day": {
      const planDay = plan.planDay ?? null;
      return { planDay, planWeek: planDay === null ? null : toWeekStart(planDay) };
    }
    case "week":
      return { planDay: null, planWeek: plan.planWeek ?? null };
    case "none":
      return { planDay: null, planWeek: null };
  }
}
