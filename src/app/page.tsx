import { Suspense } from "react";

import { ComposerSkeleton } from "@/components/composer/composer";
import { ComposerSlot } from "@/components/composer/composer-slot";
import { TopBar } from "@/components/shell/top-bar";
import { TaskList, TaskListSkeleton } from "@/components/tasks/task-list";
import { UndoBanner } from "@/components/tasks/undo-banner";

async function HomeContent({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { undo } = await searchParams;
  return (
    <>
      {typeof undo === "string" && <UndoBanner id={undo} />}
      <TaskList />
    </>
  );
}

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <>
      <TopBar title="全部任务" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-2 pt-1">
        {/* 未缓存的数据读取（含 searchParams）必须放在 Suspense 内，外壳可静态预渲染 */}
        <Suspense fallback={<TaskListSkeleton />}>
          <HomeContent searchParams={searchParams} />
        </Suspense>
      </main>
      <Suspense fallback={<ComposerSkeleton />}>
        <ComposerSlot />
      </Suspense>
    </>
  );
}
