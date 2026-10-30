import { Suspense } from "react";

import { TaskForm } from "@/components/task-form";
import { TaskList, TaskListSkeleton } from "@/components/task-list";

export default function HomePage() {
  return (
    <div className="flex flex-col gap-4">
      <TaskForm />
      {/* 未缓存的数据读取必须放在 Suspense 内（cacheComponents），外壳可静态预渲染 */}
      <Suspense fallback={<TaskListSkeleton />}>
        <TaskList />
      </Suspense>
    </div>
  );
}
