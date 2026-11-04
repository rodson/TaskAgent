import Link from "next/link";

import { EmptyState, emptyActionClass } from "@/components/ui/empty-state";
import { dayListLabel, shortDayLabel } from "@/features/planning/format";
import { getWeekPlan } from "@/features/planning/queries";
import { DistributionBar, TaskGroup } from "./plan-sections";
import type { PlanContext } from "./types";

/** US2：周一到周日 7 天 + 「待安排」；纵向堆叠保证 360px 无横向滚动（FR-010/011、research R5） */
export async function WeekPlan({ ctx }: { ctx: PlanContext }) {
  const data = await getWeekPlan(ctx.date, ctx.timeZone);
  const counts = data.days.map((day) => day.total);
  const empty = counts.every((count) => count === 0) && data.unassignedTotal === 0;

  return (
    <div className="flex flex-col gap-3">
      <DistributionBar days={data.days.map((day) => day.day)} counts={counts} ctx={ctx} />
      {empty && (
        <EmptyState
          icon="calendar-range"
          title="这一周还没有安排"
          description="给某一天添加任务，或先记下这周要做的事。"
          action={
            <Link href="#composer" className={emptyActionClass}>
              添加任务
            </Link>
          }
        />
      )}
      <div className="flex flex-col gap-3">
        {data.days.map((day) => (
          <TaskGroup
            key={day.day}
            label={`${shortDayLabel(day.day)} · ${day.total} 条`}
            tasks={day.tasks}
            ctx={ctx}
            ariaLabel={dayListLabel(day.day)}
          />
        ))}
      </div>
      <TaskGroup
        label={`待安排（${data.unassignedTotal}）`}
        tasks={data.unassigned}
        ctx={ctx}
        ariaLabel="待安排的任务"
      />
    </div>
  );
}
