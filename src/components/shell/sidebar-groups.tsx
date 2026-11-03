import Link from "next/link";

import { Icon } from "@/components/ui/icon";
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
      <h2 className="text-label text-muted">{title}</h2>
      <Link
        href={addHref}
        aria-label={addLabel}
        data-tooltip={addLabel}
        className="flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-hover active:bg-selected"
      >
        <Icon name="plus" />
      </Link>
    </div>
  );
}

/** 侧栏的项目与标签分组；读取数据库，需在 <Suspense> 内渲染 */
export async function SidebarGroups() {
  const [{ active, archived }, tags] = await Promise.all([listProjects(), listTags()]);

  return (
    <>
      <section className="flex flex-col gap-0.5 pt-3">
        <GroupHeader title="项目" addHref="/manage#projects" addLabel="新建项目" />
        {active.map((project) => (
          <NavLink key={project.id} href={`/?project=${project.id}`}>
            <Icon name="folder" />
            <span className="truncate">{project.name}</span>
          </NavLink>
        ))}
        {active.length === 0 && <p className="px-3 py-1 text-meta text-muted">暂无项目</p>}
        {archived.length > 0 && (
          <details className="group">
            <summary className="flex min-h-11 list-none items-center gap-3 rounded-[10px] px-3 text-body text-muted hover:bg-hover">
              <Icon name="chevron-right" className="transition-transform group-open:rotate-90" />
              已归档（{archived.length}）
            </summary>
            {archived.map((project) => (
              <NavLink key={project.id} href={`/?project=${project.id}`}>
                <Icon name="archive" />
                <span className="truncate">{project.name}</span>
              </NavLink>
            ))}
          </details>
        )}
      </section>
      <section className="flex flex-col gap-0.5 pt-3">
        <GroupHeader title="标签" addHref="/manage#tags" addLabel="新建标签" />
        {tags.map((tag) => (
          <NavLink key={tag.id} href={`/?tag=${tag.id}`}>
            <Icon name="hash" />
            <span className="truncate">{tag.name}</span>
          </NavLink>
        ))}
      </section>
    </>
  );
}

export function SidebarGroupsSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-0.5 pt-3" aria-hidden>
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex h-11 items-center gap-3 px-3">
          <span className="size-5 rounded bg-selected" />
          <span className="h-3 w-24 rounded bg-selected" />
        </div>
      ))}
    </div>
  );
}
