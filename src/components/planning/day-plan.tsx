import Link from "next/link";

import { EmptyState, emptyActionClass } from "@/components/ui/empty-state";
import { dayListLabel } from "@/features/planning/format";
import { getDayPlan } from "@/features/planning/queries";
import { PlanTaskRow } from "./plan-task-row";
import type { PlanContext } from "./types";

/** US1：按天制定任务。清单复用 TaskRow，空状态给出去添加与回到今天的入口（FR-007/022） */
export async function DayPlan({ ctx }: { ctx: PlanContext }) {
  const data = await getDayPlan(ctx.date, ctx.timeZone);
  if (data.tasks.length === 0) {
    return (
      <EmptyState
        icon="calendar"
        title="这一天还没有任务"
        description="用底部输入框直接把任务添加到这一天。"
        action={
          <Link href="#composer" className={emptyActionClass}>
            添加任务
          </Link>
        }
      />
    );
  }

  return (
    <section className="flex flex-col gap-1">
      <h2 className="px-1 text-meta font-medium text-muted">
        {data.weekdayLabel} · 共 {data.total} 条
      </h2>
      <ul aria-label={dayListLabel(data.day)} className="flex flex-col">
        {data.tasks.map((task) => (
          <PlanTaskRow key={task.id} task={task} ctx={ctx} />
        ))}
      </ul>
    </section>
  );
}
