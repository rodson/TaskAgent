import { EmptyState } from "@/components/ui/empty-state";
import { dayListLabel, shortDayLabel } from "@/features/planning/format";
import { getWeekReview } from "@/features/planning/queries";
import { DistributionBar, TaskGroup } from "./plan-sections";
import type { PlanContext } from "./types";

/** US4：本周完成总数、7 天分布、按天清单与「计划完成」比例；两个口径分别标注（FR-016/017） */
export async function WeekReview({ ctx }: { ctx: PlanContext }) {
  const data = await getWeekReview(ctx.date, ctx.timeZone);
  const counts = data.days.map((day) => day.completedTotal);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1 px-1">
        <p className="text-body font-medium tabular-nums">共完成 {data.completedTotal} 条</p>
        {data.percent !== null && (
          <p className="text-body tabular-nums">
            计划完成 {data.plannedDone}/{data.plannedTotal} · {data.percent}%
          </p>
        )}
        <p className="text-meta text-muted">
          「共完成」按完成时间归集；「计划完成」统计归属本周的任务，两者口径不同。
        </p>
      </div>
      <DistributionBar days={data.days.map((day) => day.day)} counts={counts} ctx={ctx} />
      {data.completedTotal === 0 && (
        <EmptyState
          icon="check"
          title="这一周还没有完成的任务"
          description="完成任务后，会按完成当天归入这一周。"
        />
      )}
      <div className="flex flex-col gap-3">
        {data.days.map((day) => (
          <TaskGroup
            key={day.day}
            label={`${shortDayLabel(day.day)} · 完成 ${day.completedTotal} 条`}
            tasks={day.tasks}
            ctx={ctx}
            ariaLabel={dayListLabel(day.day)}
          />
        ))}
      </div>
    </div>
  );
}
