import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { connection } from "next/server";

import { db } from "@/db";
import { projects, recurrenceRules, subtasks, tags, taskTags, tasks } from "@/db/schema";
import { deriveDisplayStatus, progress, type DisplayStatus, type Progress } from "./status";
import { trashCutoff, TRASH_RETENTION_MS } from "./trash";

// 数据访问层（DAL）：页面只通过这里读数据；返回值裁剪为界面所需字段（宪章 II，data-model「读模型」）

export type TaskListItem = {
  id: string;
  title: string;
  priority: "high" | "medium" | "low";
  displayStatus: DisplayStatus;
  dueAt: Date | null;
  dueHasTime: boolean;
  isRecurring: boolean;
  projectName: string | null;
  tags: { id: string; name: string }[];
  progress: Progress | null;
  completedAt: Date | null;
};

export type TaskDetail = TaskListItem & {
  notes: string;
  workflowStatus: "todo" | "in_progress";
  remindOffsetMin: number | null;
  recurrence: {
    frequency: "daily" | "weekly" | "monthly";
    weekdays: number | null;
    monthDay: number | null;
  } | null;
  subtasks: { id: string; title: string; done: boolean; position: number }[];
  projectId: string | null;
};

export type TrashItem = {
  id: string;
  title: string;
  deletedAt: Date;
  purgeAt: Date;
  /** 距彻底删除还剩的天数（向上取整，至少 1） */
  daysLeft: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const listColumns = {
  id: tasks.id,
  title: tasks.title,
  priority: tasks.priority,
  workflowStatus: tasks.workflowStatus,
  completedAt: tasks.completedAt,
  dueAt: tasks.dueAt,
  dueHasTime: tasks.dueHasTime,
  recurrenceRuleId: tasks.recurrenceRuleId,
  projectName: projects.name,
};

function selectList() {
  return db.select(listColumns).from(tasks).leftJoin(projects, eq(tasks.projectId, projects.id));
}

type ListRow = Awaited<ReturnType<typeof selectList>>[number];

/** 一次性为多条任务补上标签与子任务进度，避免逐条查询 */
async function enrich(rows: ListRow[], now: Date): Promise<TaskListItem[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const tagRows = await db
    .select({ taskId: taskTags.taskId, id: tags.id, name: tags.name })
    .from(taskTags)
    .innerJoin(tags, eq(taskTags.tagId, tags.id))
    .where(inArray(taskTags.taskId, ids))
    .orderBy(asc(tags.name));
  const tagsByTask = new Map<string, { id: string; name: string }[]>();
  for (const { taskId, id, name } of tagRows) {
    tagsByTask.set(taskId, [...(tagsByTask.get(taskId) ?? []), { id, name }]);
  }

  const counts = await db
    .select({
      taskId: subtasks.taskId,
      total: sql<number>`count(*)`,
      done: sql<number>`count(${subtasks.completedAt})`,
    })
    .from(subtasks)
    .where(inArray(subtasks.taskId, ids))
    .groupBy(subtasks.taskId);
  const countsByTask = new Map(counts.map((c) => [c.taskId, c]));

  return rows.map((r) => {
    const count = countsByTask.get(r.id);
    return {
      id: r.id,
      title: r.title,
      priority: r.priority,
      displayStatus: deriveDisplayStatus(r, now),
      dueAt: r.dueAt,
      dueHasTime: r.dueHasTime,
      isRecurring: r.recurrenceRuleId !== null,
      projectName: r.projectName,
      tags: tagsByTask.get(r.id) ?? [],
      progress: count ? progress(Number(count.done), Number(count.total)) : null,
      completedAt: r.completedAt,
    };
  });
}

/** 主列表：未完成任务 + 底部“已完成（N）”分组（FR-036）；归档项目中的任务不出现（FR-011） */
export async function listTasks(): Promise<{ open: TaskListItem[]; completed: TaskListItem[] }> {
  await connection();
  const now = new Date();

  const rows = await selectList()
    .where(and(isNull(tasks.deletedAt), or(isNull(tasks.projectId), isNull(projects.archivedAt))))
    // 默认按截止时间：有截止时间的升序在前，无截止时间的按创建时间倒序在后
    .orderBy(sql`${tasks.dueAt} is null`, asc(tasks.dueAt), desc(tasks.createdAt));

  const items = await enrich(rows, now);
  const open = items.filter((t) => t.completedAt === null);
  const completed = items
    .filter((t) => t.completedAt !== null)
    .sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime());
  return { open, completed };
}

/** 任务详情；不存在或已在回收站返回 null */
export async function getTaskDetail(id: string): Promise<TaskDetail | null> {
  await connection();
  const now = new Date();

  const [row] = await db
    .select({
      ...listColumns,
      notes: tasks.notes,
      remindOffsetMin: tasks.remindOffsetMin,
      projectId: tasks.projectId,
      frequency: recurrenceRules.frequency,
      weekdays: recurrenceRules.weekdays,
      monthDay: recurrenceRules.monthDay,
    })
    .from(tasks)
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .leftJoin(recurrenceRules, eq(tasks.recurrenceRuleId, recurrenceRules.id))
    .where(and(eq(tasks.id, id), isNull(tasks.deletedAt)));
  if (!row) return null;

  const [item] = await enrich([row], now);
  const subtaskRows = await db
    .select({
      id: subtasks.id,
      title: subtasks.title,
      completedAt: subtasks.completedAt,
      position: subtasks.position,
    })
    .from(subtasks)
    .where(eq(subtasks.taskId, id))
    .orderBy(asc(subtasks.position));

  return {
    ...item,
    notes: row.notes,
    workflowStatus: row.workflowStatus,
    remindOffsetMin: row.remindOffsetMin,
    recurrence: row.frequency
      ? { frequency: row.frequency, weekdays: row.weekdays, monthDay: row.monthDay }
      : null,
    subtasks: subtaskRows.map((s) => ({
      id: s.id,
      title: s.title,
      done: s.completedAt !== null,
      position: s.position,
    })),
    projectId: row.projectId,
  };
}

const inTrash = (now: Date) =>
  and(isNotNull(tasks.deletedAt), gte(tasks.deletedAt, trashCutoff(now)));

/** 回收站：删除不足 30 天的任务，最近删除的在前 */
export async function listTrash(): Promise<TrashItem[]> {
  await connection();
  const now = new Date();
  const rows = await db
    .select({ id: tasks.id, title: tasks.title, deletedAt: tasks.deletedAt })
    .from(tasks)
    .where(inTrash(now))
    .orderBy(desc(tasks.deletedAt));
  return rows.map((r) => {
    const purgeAt = new Date(r.deletedAt!.getTime() + TRASH_RETENTION_MS);
    const daysLeft = Math.max(1, Math.ceil((purgeAt.getTime() - now.getTime()) / DAY_MS));
    return { id: r.id, title: r.title, deletedAt: r.deletedAt!, purgeAt, daysLeft };
  });
}

/** 无 JS 删除后的撤销横幅用：任务仍在回收站时返回标题 */
export async function getTrashedTask(id: string): Promise<{ id: string; title: string } | null> {
  await connection();
  const [row] = await db
    .select({ id: tasks.id, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, id), inTrash(new Date())));
  return row ?? null;
}
