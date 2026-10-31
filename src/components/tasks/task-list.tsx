import Link from "next/link";

import { hasFiltersOrSearch, listHref } from "@/features/tasks/list-url";
import { listTasks } from "@/features/tasks/queries";
import type { ListQuery } from "@/features/tasks/validation";
import { CompletedGroup } from "./completed-group";
import { TaskRow } from "./task-row";

export async function TaskList({ query }: { query: ListQuery }) {
  const { open, completed } = await listTasks(query);
  const filtered = hasFiltersOrSearch(query);

  if (open.length === 0 && completed.length === 0) {
    if (filtered) {
      // 筛选或搜索结果为空：说明 + 清除入口（Edge Cases）
      return (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <p className="text-muted">没有符合条件的任务。</p>
          <Link
            href={listHref({ project: query.project })}
            className="flex min-h-11 items-center rounded-full border border-border px-4 text-sm hover:bg-surface-hover"
          >
            清除筛选/搜索
          </Link>
        </div>
      );
    }
    return <p className="py-16 text-center text-muted">还没有任务，在下方输入框添加一个吧。</p>;
  }

  return (
    <>
      {open.length > 0 ? (
        <ul aria-label="任务" className="flex flex-col">
          {open.map((task) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </ul>
      ) : (
        <p className="py-10 text-center text-muted">
          {filtered ? "没有符合条件的未完成任务。" : "没有未完成的任务。"}
        </p>
      )}
      <CompletedGroup tasks={completed} />
    </>
  );
}

export function TaskListSkeleton() {
  return (
    <ul className="flex flex-col gap-2 pt-2" aria-busy="true" aria-label="加载中">
      {Array.from({ length: 4 }, (_, i) => (
        <li key={i} className="h-11 animate-pulse rounded-xl bg-surface-hover" />
      ))}
    </ul>
  );
}
