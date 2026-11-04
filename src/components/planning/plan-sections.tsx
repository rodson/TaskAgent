import Link from "next/link";

import { weekdayLabel } from "@/features/planning/format";
import { planHref } from "@/features/planning/plan-url";
import type { PlanTaskItem } from "@/features/planning/queries";
import { PlanTaskRow } from "./plan-task-row";
import type { PlanContext } from "./types";

/** 7 格紧凑分布条：0 的日期也显示，不产生横向滚动（FR-010/016） */
export function DistributionBar({
  days,
  counts,
  ctx,
}: {
  days: string[];
  counts: number[];
  ctx: PlanContext;
}) {
  return (
    <ul
      aria-label={ctx.mode === "plan" ? "本周每日任务数" : "本周每日完成数"}
      className="grid grid-cols-7 gap-1"
    >
      {days.map((day, index) => (
        <li key={day} className="min-w-0">
          <Link
            href={planHref({ scope: "day", mode: ctx.mode, date: day })}
            aria-current={day === ctx.date ? "location" : undefined}
            className="flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-[10px] bg-selected px-1 py-2 hover:bg-hover active:bg-selected"
          >
            {/* 完整可访问名称放在文本里（既满足 axe 的 label-content-name-mismatch，
                也让 getByRole + textContent 能读到「（N 条）」）；可见的紧凑数字不参与命名 */}
            <span className="sr-only">{`跳到${weekdayLabel(day)}（${counts[index]} 条）`}</span>
            <span aria-hidden className="text-meta text-muted">
              {weekdayLabel(day)}
            </span>
            <span aria-hidden className="text-body font-medium tabular-nums">
              {counts[index]}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** 按天分组的任务清单；空日期显示说明而不是省略 */
export function TaskGroup({
  label,
  tasks,
  ctx,
  ariaLabel,
}: {
  label: string;
  tasks: PlanTaskItem[];
  ctx: PlanContext;
  ariaLabel: string;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-1">
      <h2 className="px-1 text-meta font-medium text-muted">{label}</h2>
      {tasks.length === 0 ? (
        <p className="px-1 py-3 text-meta text-muted">没有任务</p>
      ) : (
        <ul aria-label={ariaLabel} className="flex flex-col">
          {tasks.map((task) => (
            <PlanTaskRow key={task.id} task={task} ctx={ctx} />
          ))}
        </ul>
      )}
    </section>
  );
}
