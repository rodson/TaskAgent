import { notFound } from "next/navigation";
import { Suspense } from "react";

import { TopBar } from "@/components/shell/top-bar";
import { TaskDetailForm } from "@/components/tasks/task-detail-form";
import { getTaskDetail } from "@/features/tasks/queries";
import { taskIdSchema } from "@/features/tasks/validation";

async function TaskDetailContent({ params }: Pick<PageProps<"/tasks/[id]">, "params">) {
  const { id } = await params;
  const taskId = taskIdSchema.safeParse(id);
  // 不存在或已在回收站 → 404（contracts/routes.md）
  const task = taskId.success ? await getTaskDetail(taskId.data) : null;
  if (!task) notFound();

  return (
    <>
      <TopBar title={task.title} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-2 pb-10">
        <TaskDetailForm task={task} />
      </main>
    </>
  );
}

function TaskDetailSkeleton() {
  return (
    <>
      <TopBar title="任务详情" />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pt-2" aria-busy="true">
        <div className="h-11 animate-pulse rounded-xl bg-surface-hover" />
        <div className="h-32 animate-pulse rounded-xl bg-surface-hover" />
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
