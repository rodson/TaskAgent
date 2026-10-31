import type { Metadata } from "next";
import { Suspense } from "react";

import { ProjectManager } from "@/components/manage/project-manager";
import { TagManager } from "@/components/manage/tag-manager";
import { TopBar } from "@/components/shell/top-bar";
import { TaskListSkeleton } from "@/components/tasks/task-list";
import { listProjects } from "@/features/projects/queries";
import { listTags } from "@/features/tags/queries";

export const metadata: Metadata = { title: "管理" };

async function TagsSection() {
  return <TagManager tags={await listTags()} />;
}

async function ProjectsSection() {
  const { active, archived } = await listProjects();
  return (
    <ProjectManager
      projects={[
        ...active.map((p) => ({ ...p, archived: false })),
        ...archived.map((p) => ({ ...p, archived: true })),
      ]}
    />
  );
}

export default function ManagePage() {
  return (
    <>
      <TopBar title="管理" />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 pt-2 pb-10">
        <section id="projects" aria-labelledby="projects-heading" className="flex flex-col gap-3">
          <h2 id="projects-heading" className="text-base font-semibold">
            项目
          </h2>
          <Suspense fallback={<TaskListSkeleton />}>
            <ProjectsSection />
          </Suspense>
        </section>
        <section id="tags" aria-labelledby="tags-heading" className="flex flex-col gap-3">
          <h2 id="tags-heading" className="text-base font-semibold">
            标签
          </h2>
          <Suspense fallback={<TaskListSkeleton />}>
            <TagsSection />
          </Suspense>
        </section>
      </main>
    </>
  );
}
