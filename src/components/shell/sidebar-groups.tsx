import Link from "next/link";

import { listProjects } from "@/features/projects/queries";
import { listTags } from "@/features/tags/queries";
import { NavLink } from "./nav-link";

function GroupHeader({
  title,
  addHref,
  addLabel,
}: {
  title: string;
  addHref: string;
  addLabel: string;
}) {
  return (
    <div className="flex items-center justify-between pl-3">
      <h2 className="text-xs font-medium text-muted">{title}</h2>
      <Link
        href={addHref}
        aria-label={addLabel}
        className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-surface-hover"
      >
        +
      </Link>
    </div>
  );
}

/** 侧栏的项目与标签分组；读取数据库，需在 <Suspense> 内渲染 */
export async function SidebarGroups() {
  const [{ active, archived }, tags] = await Promise.all([listProjects(), listTags()]);

  return (
    <>
      <section className="flex flex-col gap-0.5">
        <GroupHeader title="项目" addHref="/manage#projects" addLabel="新建项目" />
        {active.map((project) => (
          <NavLink key={project.id} href={`/?project=${project.id}`}>
            <span aria-hidden className="w-4 text-center">
              📁
            </span>
            <span className="truncate">{project.name}</span>
          </NavLink>
        ))}
        {active.length === 0 && <p className="px-3 py-1 text-xs text-muted">暂无项目</p>}
        {archived.length > 0 && (
          <details className="group">
            <summary className="flex min-h-11 list-none items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-surface-hover">
              <span aria-hidden className="transition-transform group-open:rotate-90">
                ▸
              </span>
              已归档（{archived.length}）
            </summary>
            {archived.map((project) => (
              <NavLink key={project.id} href={`/?project=${project.id}`}>
                <span aria-hidden className="w-4 text-center">
                  🗄
                </span>
                <span className="truncate">{project.name}</span>
              </NavLink>
            ))}
          </details>
        )}
      </section>
      <section className="flex flex-col gap-0.5">
        <GroupHeader title="标签" addHref="/manage#tags" addLabel="新建标签" />
        {tags.map((tag) => (
          <NavLink key={tag.id} href={`/?tag=${tag.id}`}>
            <span aria-hidden className="w-4 text-center">
              #
            </span>
            <span className="truncate">{tag.name}</span>
          </NavLink>
        ))}
      </section>
    </>
  );
}

export function SidebarGroupsSkeleton() {
  return <div className="mx-3 h-24 animate-pulse rounded-lg bg-surface-hover" aria-hidden />;
}
