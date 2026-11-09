import { Suspense } from "react";

import { ComposerSkeleton } from "@/components/composer/composer";
import { ComposerSlot } from "@/components/composer/composer-slot";
import { NewTaskLink } from "@/components/shell/nav-link";
import { TopBar } from "@/components/shell/top-bar";
import { RememberListUrl } from "@/components/tasks/back-link";
import { ActiveFilters } from "@/components/tasks/active-filters";
import { FilterBar } from "@/components/tasks/filter-bar";
import { QuickFilters, QuickFiltersSkeleton } from "@/components/tasks/quick-filters";
import { SearchBox } from "@/components/tasks/search-box";
import { TaskList, TaskListSkeleton, type ListView } from "@/components/tasks/task-list";
import { UndoBanner } from "@/components/tasks/undo-banner";
import { getProjectSummary } from "@/features/projects/queries";
import { listTags } from "@/features/tags/queries";
import { listQuerySchema, type ListQuery } from "@/features/tasks/validation";

async function viewTitle(query: ListQuery) {
  if (query.project) {
    const project = await getProjectSummary(query.project);
    if (project) return { title: project.name, project };
  }
  if (query.status.length === 1 && query.status[0] === "overdue") return { title: "已延期" };
  return { title: "全部任务" };
}

/** 已延期视图 = 侧栏“已延期”入口（只有状态“已延期”这一个条件） */
function listView(query: ListQuery): ListView {
  if (query.project) return "project";
  const onlyOverdue =
    query.status.length === 1 &&
    query.status[0] === "overdue" &&
    query.due === undefined &&
    query.tag.length === 0 &&
    query.priority.length === 0;
  return onlyOverdue ? "overdue" : "all";
}

async function HomeContent({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const params = await searchParams;
  const query = listQuerySchema.parse(params);
  const [{ title, project }, tags] = await Promise.all([viewTitle(query), listTags()]);

  return (
    <>
      <TopBar
        title={title}
        subtitle={
          project && (
            <>
              已完成 {project.done} / 共 {project.total}
              {project.archived && " · 已归档"}
            </>
          )
        }
        actions={<NewTaskLink />}
      />
      <RememberListUrl />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-2 px-2 pt-1">
        <QuickFilters query={query} />
        {/* 列表工具栏：唯一的搜索框 + 筛选 + 排序（002 research R6） */}
        <div className="flex items-center gap-2 px-1">
          <div className="min-w-0 flex-1">
            <SearchBox query={query} />
          </div>
          <FilterBar query={query} tags={tags} />
        </div>
        <ActiveFilters query={query} tags={tags} />
        {typeof params.undo === "string" && <UndoBanner id={params.undo} />}
        <TaskList query={query} view={listView(query)} />
      </main>
    </>
  );
}

function HomeSkeleton() {
  return (
    <>
      <TopBar title="全部任务" />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-2 px-2 pt-1">
        <QuickFiltersSkeleton />
        <div className="flex gap-2 px-1">
          <div className="h-11 flex-1 rounded-full bg-selected" />
          <div className="h-11 w-11 rounded-full bg-selected sm:w-20" />
          <div className="h-11 w-11 rounded-full bg-selected sm:w-28" />
        </div>
        <TaskListSkeleton />
      </main>
    </>
  );
}

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <>
      {/* 未缓存的数据读取（含 searchParams）必须放在 Suspense 内，外壳可静态预渲染 */}
      <Suspense fallback={<HomeSkeleton />}>
        <HomeContent searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<ComposerSkeleton />}>
        <ComposerSlot />
      </Suspense>
    </>
  );
}
