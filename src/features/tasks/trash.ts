import "server-only";
import { and, isNotNull, lt } from "drizzle-orm";

import { db } from "@/db";
import { tasks } from "@/db/schema";

// 回收站保留期（FR-007）。不放进 "use server" 的 actions.ts，否则会被暴露为可调用的 action。

export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** 早于此时刻删除的任务视为已过期，所有查询都把它们当作不存在（research R8） */
export function trashCutoff(now: Date) {
  return new Date(now.getTime() - TRASH_RETENTION_MS);
}

/** 物理删除过期的回收站任务；subtasks、task_tags 经 ON DELETE CASCADE 一并删除 */
export async function purgeExpiredTrash(now = new Date()) {
  await db
    .delete(tasks)
    .where(and(isNotNull(tasks.deletedAt), lt(tasks.deletedAt, trashCutoff(now))));
}
