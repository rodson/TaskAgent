import "server-only";
import { and, asc, count, eq, isNull } from "drizzle-orm";
import { connection } from "next/server";

import { db } from "@/db";
import { projects, tasks } from "@/db/schema";

export type ProjectItem = { id: string; name: string };

/** 侧栏与管理页：未归档项目与已归档项目分开 */
export async function listProjects(): Promise<{
  active: ProjectItem[];
  archived: ProjectItem[];
}> {
  await connection();
  const rows = await db
    .select({ id: projects.id, name: projects.name, archivedAt: projects.archivedAt })
    .from(projects)
    .orderBy(asc(projects.createdAt), asc(projects.name));
  return {
    active: rows.filter((p) => !p.archivedAt).map(({ id, name }) => ({ id, name })),
    archived: rows.filter((p) => p.archivedAt).map(({ id, name }) => ({ id, name })),
  };
}

/** 项目视图页头的“已完成 X / 共 Y”，只统计未删除任务（US2 场景 3） */
export async function getProjectSummary(
  id: string,
): Promise<{ id: string; name: string; archived: boolean; done: number; total: number } | null> {
  await connection();
  const project = await db.query.projects.findFirst({ where: eq(projects.id, id) });
  if (!project) return null;

  const [stats] = await db
    .select({ total: count(), done: count(tasks.completedAt) })
    .from(tasks)
    .where(and(eq(tasks.projectId, id), isNull(tasks.deletedAt)));
  return {
    id: project.id,
    name: project.name,
    archived: project.archivedAt !== null,
    done: stats.done,
    total: stats.total,
  };
}
