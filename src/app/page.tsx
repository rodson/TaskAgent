import { Suspense } from "react";

import { ComposerSkeleton } from "@/components/composer/composer";
import { ComposerSlot } from "@/components/composer/composer-slot";
import { TopBar } from "@/components/shell/top-bar";
import { FilterBar } from "@/components/tasks/filter-bar";
import { SearchBox } from "@/components/tasks/search-box";
import { TaskList, TaskListSkeleton } from "@/components/tasks/task-list";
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

async function HomeContent({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const params = await searchParams;
  const query = listQuerySchema.parse(params);
  const [{ title, project }, tags] = await Promise.all([viewTitle(query), listTags()]);

  return (
    <>
      <TopBar title={title}>
        <FilterBar query={query} tags={tags} />
      </TopBar>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-2 px-2 pt-1">
        <div className="px-1">
          <SearchBox query={query} autoFocus={params.focus === "search"} />
        </div>
        {project && (
          <p className="px-3 text-sm text-muted">
            已完成 {project.done} / 共 {project.total}
            {project.archived && " · 已归档"}
          </p>
        )}
        {typeof params.undo === "string" && <UndoBanner id={params.undo} />}
        <TaskList query={query} />
      </main>
    </>
  );
}

function HomeSkeleton() {
  return (
    <>
      <TopBar title="全部任务" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-2 pt-1">
        <div className="mx-1 h-11 rounded-full border border-border" />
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
