import { EmptyState } from "@/components/ui/empty-state";
import { getDayReview } from "@/features/planning/queries";
import { PlanTaskRow } from "./plan-task-row";
import type { PlanContext } from "./types";

/** US3：按完成时间查看某天完成的任务（FR-015/016/022） */
export async function DayReview({ ctx }: { ctx: PlanContext }) {
  const data = await getDayReview(ctx.date, ctx.timeZone);
  return (
    <div className="flex flex-col gap-1">
      <p className="px-1 py-2 text-body font-medium tabular-nums">
        共完成 {data.completedTotal} 条
      </p>
      {data.tasks.length === 0 ? (
        <EmptyState
          icon="check"
          title="这一天还没有完成的任务"
          description="任务完成时，会按完成时刻出现在这里，与计划日期无关。"
        />
      ) : (
        <ul aria-label={`${data.day}完成的任务`} className="flex flex-col">
          {data.tasks.map((task) => (
            <PlanTaskRow key={task.id} task={task} ctx={ctx} />
          ))}
        </ul>
      )}
    </div>
  );
}
