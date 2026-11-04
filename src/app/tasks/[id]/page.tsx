import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SidebarToggle } from "@/components/shell/sidebar-toggle";
import { TopBar } from "@/components/shell/top-bar";
import { BackLink } from "@/components/tasks/back-link";
import { TaskDetailForm } from "@/components/tasks/task-detail-form";
import { listProjects } from "@/features/projects/queries";
import { listTags } from "@/features/tags/queries";
import { getTaskDetail } from "@/features/tasks/queries";
import { formatLocalDay, toWeekStart, weekBounds } from "@/features/planning/calendar";
import { formatDueAbsolute, toDueDateText, toLocalInputValue } from "@/features/tasks/time";
import { resolveTimeZone } from "@/features/tasks/timezone";
import { taskIdSchema } from "@/features/tasks/validation";

async function TaskDetailContent({ params }: Pick<PageProps<"/tasks/[id]">, "params">) {
  const { id } = await params;
  const taskId = taskIdSchema.safeParse(id);
  // 不存在或已在回收站 → 404（contracts/routes.md）
  const task = taskId.success ? await getTaskDetail(taskId.data) : null;
  if (!task) notFound();

  const [tags, { active, archived }] = await Promise.all([listTags(), listProjects()]);
  // 项目选择不列出归档项目，但保留任务当前所属的归档项目（FR-011）
  const current = archived.find((p) => p.id === task.projectId);
  const timeZone = await resolveTimeZone();
  const now = new Date();
  const { dueAt, dueHasTime, remindOffsetMin } = task;
  // 计划归属选项按任务当前所属周生成；无计划时用用户时区的今天所在周（003 FR-002/003）
  const monday =
    task.planWeek ?? toWeekStart(task.planDay ?? formatLocalDay(now.getTime(), timeZone));
  const options = {
    plan: { monday, days: weekBounds(monday, timeZone).days },
    tags: tags.map(({ id, name }) => ({ id, name })),
    projects: current ? [...active, { ...current, name: `${current.name}（已归档）` }] : active,
    schedule: dueAt
      ? {
          dueLabel: formatDueAbsolute(dueAt, dueHasTime, now, timeZone),
          // 有具体时刻的预填到日期时间选择器；只有日期的预填为带年份的文本（解析器原样取用）
          dueText: dueHasTime ? undefined : toDueDateText(dueAt, timeZone),
          dueLocal: dueHasTime ? toLocalInputValue(dueAt, timeZone) : undefined,
          remindLocal:
            remindOffsetMin !== null
              ? toLocalInputValue(new Date(dueAt.getTime() - remindOffsetMin * 60_000), timeZone)
              : undefined,
        }
      : {},
  };

  return (
    <>
      <TopBar title={task.title} leading={<BackLink />} actions={<SidebarToggle />} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-2 pb-10">
        <TaskDetailForm task={task} options={options} />
      </main>
    </>
  );
}

function TaskDetailSkeleton() {
  return (
    <>
      <TopBar title="任务详情" leading={<BackLink />} actions={<SidebarToggle />} />
      {/* 与 TaskDetailForm 首屏一致：标题、备注两个字段（标签 + 输入框） */}
      <main
        className="mx-auto flex w-full max-w-3xl animate-pulse flex-col gap-4 px-4 pt-2"
        aria-busy="true"
      >
        <div className="flex flex-col gap-1.5">
          <div className="h-[18px] w-10 rounded bg-selected" />
          <div className="h-11 rounded-[10px] bg-selected" />
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="h-[18px] w-10 rounded bg-selected" />
          <div className="h-32 rounded-[10px] bg-selected" />
        </div>
      </main>
    </>
  );
}

export default function TaskPage({ params }: PageProps<"/tasks/[id]">) {
  return (
    <Suspense fallback={<TaskDetailSkeleton />}>
      <TaskDetailContent params={params} />
    </Suspense>
  );
}
