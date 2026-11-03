import Link from "next/link";

import { NewTaskLink } from "@/components/shell/nav-link";
import { EmptyState, emptyActionClass } from "@/components/ui/empty-state";
import { hasFiltersOrSearch, listHref } from "@/features/tasks/list-url";
import { listTasks } from "@/features/tasks/queries";
import type { ListQuery } from "@/features/tasks/validation";
import { CompletedGroup } from "./completed-group";
import { TaskRow } from "./task-row";

/** 当前视图：决定没有任务时显示哪种空状态（002 research R8） */
export type ListView = "all" | "overdue" | "project";

export async function TaskList({ query, view = "all" }: { query: ListQuery; view?: ListView }) {
  const { open, completed } = await listTasks(query);
  const filtered = hasFiltersOrSearch(query);

  if (open.length === 0 && completed.length === 0) {
    if (view === "overdue" && !query.q) {
      return (
        <EmptyState icon="circle-check" title="没有已延期的任务" description="一切都在按计划进行" />
      );
    }
    if (filtered) {
      // 筛选或搜索结果为空：说明 + 清除入口（Edge Cases）
      return (
        <EmptyState
          icon="search"
          title="没有符合条件的任务。"
          description="换个关键词，或清除筛选条件再看看"
          action={
            <Link href={listHref({ project: query.project })} className={emptyActionClass}>
              清除筛选/搜索
            </Link>
          }
        />
      );
    }
    if (view === "project") {
      return (
        <EmptyState
          icon="folder"
          title="这个项目还没有任务"
          action={<NewTaskLink variant="text" />}
        />
      );
    }
    return (
      <EmptyState
        icon="circle-check"
        title="还没有任务"
        description="在下方输入框写下第一件要做的事"
        action={<NewTaskLink variant="text" />}
      />
    );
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
        <p className="py-10 text-center text-meta text-muted">
          {filtered ? "没有符合条件的未完成任务。" : "没有未完成的任务。"}
        </p>
      )}
      <CompletedGroup tasks={completed} />
    </>
  );
}

/** 与真实任务行同尺寸的占位（单行标题行高 52px），避免加载完成时跳动（002 research R9） */
export function TaskListSkeleton() {
  return (
    <ul className="flex flex-col pt-1" aria-busy="true" aria-label="加载中">
      {Array.from({ length: 4 }, (_, i) => (
        <li key={i} className="flex h-[52px] animate-pulse items-center gap-3 px-3">
          <span className="size-5 shrink-0 rounded-full bg-selected" />
          <span className="h-3.5 w-2/3 rounded bg-selected" />
        </li>
      ))}
    </ul>
  );
}
