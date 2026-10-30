import "server-only";
import { asc, desc } from "drizzle-orm";

import { db } from "@/db";
import { tasks } from "@/db/schema";

// 数据访问层（DAL）：页面只通过这里读数据，便于后续统一加鉴权
export async function listTasks() {
  return db
    .select({ id: tasks.id, title: tasks.title, completed: tasks.completed })
    .from(tasks)
    .orderBy(asc(tasks.completed), desc(tasks.createdAt));
}

export type TaskListItem = Awaited<ReturnType<typeof listTasks>>[number];
