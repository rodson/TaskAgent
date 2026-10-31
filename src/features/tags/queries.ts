import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { connection } from "next/server";

import { db } from "@/db";
import { tags, taskTags, tasks } from "@/db/schema";

export type TagItem = { id: string; name: string; isPreset: boolean; taskCount: number };

/** 全部标签及其关联的未删除任务数（删除标签时提示受影响任务数，FR-012） */
export async function listTags(): Promise<TagItem[]> {
  await connection();
  const rows = await db
    .select({
      id: tags.id,
      name: tags.name,
      isPreset: tags.isPreset,
      taskCount: sql<number>`count(${tasks.id})`,
    })
    .from(tags)
    .leftJoin(taskTags, eq(taskTags.tagId, tags.id))
    .leftJoin(tasks, sql`${tasks.id} = ${taskTags.taskId} and ${tasks.deletedAt} is null`)
    .groupBy(tags.id)
    .orderBy(asc(tags.createdAt), asc(tags.name));
  return rows.map((r) => ({ ...r, taskCount: Number(r.taskCount) }));
}
