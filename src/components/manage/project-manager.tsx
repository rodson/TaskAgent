"use client";

import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import {
  createProject,
  deleteProject,
  renameProject,
  setProjectArchived,
} from "@/features/projects/actions";
import { PROJECT_NAME_MAX } from "@/features/projects/validation";
import { NameList } from "./name-list";

type Project = { id: string; name: string; archived: boolean };

/** 归档 / 取消归档：无需反馈，普通表单 action 绑定 id */
function ArchiveToggle({ project }: { project: Project }) {
  const guardOffline = useOfflineGuard();
  return (
    <form action={setProjectArchived.bind(null, project.id)} onSubmit={guardOffline}>
      <input type="hidden" name="archived" value={project.archived ? "0" : "1"} />
      <button
        type="submit"
        aria-label={`${project.archived ? "取消归档" : "归档"}：${project.name}`}
        className="min-h-11 rounded-full border border-border px-4 text-sm hover:bg-surface-hover active:bg-surface-hover"
      >
        {project.archived ? "取消归档" : "归档"}
      </button>
    </form>
  );
}

export function ProjectManager({ projects }: { projects: Project[] }) {
  return (
    <NameList
      noun="项目"
      maxLength={PROJECT_NAME_MAX}
      items={projects.map((project) => ({
        id: project.id,
        name: project.name,
        extra: (
          <>
            {project.archived && <span className="text-sm text-muted">已归档</span>}
            <ArchiveToggle project={project} />
          </>
        ),
      }))}
      createAction={createProject}
      renameAction={renameProject}
      deleteAction={deleteProject}
      cancelHref="/manage#projects"
    />
  );
}
