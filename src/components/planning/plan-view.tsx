import { DayPlan } from "./day-plan";
import { DayReview } from "./day-review";
import { WeekPlan } from "./week-plan";
import { WeekReview } from "./week-review";
import type { PlanContext } from "./types";

/** 纯分发器：四个视图组件各自 async 取数，调用方已把它们放在 <Suspense> 内 */
export function PlanView({ ctx }: { ctx: PlanContext }) {
  if (ctx.mode === "review") {
    return ctx.scope === "week" ? <WeekReview ctx={ctx} /> : <DayReview ctx={ctx} />;
  }
  return ctx.scope === "week" ? <WeekPlan ctx={ctx} /> : <DayPlan ctx={ctx} />;
}
