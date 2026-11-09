import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  isNull,
  or,
  gt,
  lt,
  lte,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { connection } from "next/server";

import { db } from "@/db";
import { projects, recurrenceRules, subtasks, tags, taskTags, tasks } from "@/db/schema";
import {
  formatLocalDay,
  localDayRange,
  toWeekStart,
  weekBounds,
} from "@/features/planning/calendar";
import { escapeLike } from "./search";
import { deriveDisplayStatus, progress, type DisplayStatus, type Progress } from "./status";
import { formatDue } from "./time";
import { resolveTimeZone } from "./timezone";
import { trashCutoff, TRASH_RETENTION_MS } from "./trash";
import { EMPTY_LIST_QUERY, type DueRange, type ListQuery, type Sort } from "./validation";

// 数据访问层（DAL）：页面只通过这里读数据；返回值裁剪为界面所需字段（宪章 II，data-model「读模型」）

export type TaskListItem = {
  id: string;
  title: string;
  priority: "high" | "medium" | "low";
  displayStatus: DisplayStatus;
  workflowStatus: "todo" | "in_progress";
  dueAt: Date | null;
  /** 按用户时区格式化后的截止时间（如“明天 15:00”），无截止时间为 null */
  dueLabel: string | null;
  dueHasTime: boolean;
  isRecurring: boolean;
  projectName: string | null;
  tags: { id: string; name: string }[];
  progress: Progress | null;
  completedAt: Date | null;
  /** 计划归属：本地日历日字符串，与截止时间独立（003 data-model） */
  planDay: string | null;
  planWeek: string | null;
};

export type TaskDetail = TaskListItem & {
  notes: string;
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

export const listColumns = {
  id: tasks.id,
  title: tasks.title,
  priority: tasks.priority,
  workflowStatus: tasks.workflowStatus,
  completedAt: tasks.completedAt,
  dueAt: tasks.dueAt,
  dueHasTime: tasks.dueHasTime,
  recurrenceRuleId: tasks.recurrenceRuleId,
  projectName: projects.name,
  planDay: tasks.planDay,
  planWeek: tasks.planWeek,
};

function selectList() {
  return db.select(listColumns).from(tasks).leftJoin(projects, eq(tasks.projectId, projects.id));
}

export type ListRow = Awaited<ReturnType<typeof selectList>>[number];

/** 一次性为多条任务补上标签、子任务进度与格式化后的截止时间，避免逐条查询 */
export async function enrich(rows: ListRow[], now: Date): Promise<TaskListItem[]> {
  if (rows.length === 0) return [];
  const timeZone = await resolveTimeZone();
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
      workflowStatus: r.workflowStatus,
      dueAt: r.dueAt,
      dueLabel: r.dueAt ? formatDue(r.dueAt, r.dueHasTime, now, timeZone) : null,
      dueHasTime: r.dueHasTime,
      isRecurring: r.recurrenceRuleId !== null,
      projectName: r.projectName,
      tags: tagsByTask.get(r.id) ?? [],
      progress: count ? progress(Number(count.done), Number(count.total)) : null,
      completedAt: r.completedAt,
      planDay: r.planDay,
      planWeek: r.planWeek,
    };
  });
}

const PRIORITY_RANK = sql`case ${tasks.priority} when 'high' then 0 when 'medium' then 1 else 2 end`;
// 有截止时间的升序在前，无截止时间的按创建时间倒序在后
const BY_DUE = [sql`${tasks.dueAt} is null`, asc(tasks.dueAt), desc(tasks.createdAt)];

const ORDER_BY: Record<Sort, SQL[]> = {
  due: BY_DUE,
  priority: [PRIORITY_RANK, ...BY_DUE],
  created: [desc(tasks.createdAt)],
};

type DueBounds = { start: number; end: number };

/** 按用户时区把 due=today|week 解析成 due_at 的半开绝对时间区间 */
async function dueRangeBounds(
  due: DueRange | undefined,
  now: Date,
): Promise<DueBounds | undefined> {
  if (!due) return undefined;
  const timeZone = await resolveTimeZone();
  const day = formatLocalDay(now.getTime(), timeZone);
  if (due === "today") {
    const { start, end } = localDayRange(day, timeZone);
    return { start, end };
  }
  const { start, end } = weekBounds(toWeekStart(day), timeZone);
  return { start, end };
}

/** 除状态外的筛选条件（SQL）；状态按显示状态在内存中匹配，与 deriveDisplayStatus 完全一致 */
function filterConditions(query: ListQuery, dueBounds?: DueBounds): SQL | undefined {
  const conditions: (SQL | undefined)[] = [isNull(tasks.deletedAt)];

  // 未指定项目时排除归档项目中的任务；指定项目时（含归档项目）只看该项目（FR-011）
  conditions.push(
    query.project
      ? eq(tasks.projectId, query.project)
      : or(isNull(tasks.projectId), isNull(projects.archivedAt)),
  );

  if (query.tag.length > 0) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(taskTags)
          .where(and(eq(taskTags.taskId, tasks.id), inArray(taskTags.tagId, query.tag))),
      ),
    );
  }

  if (query.priority.length > 0) conditions.push(inArray(tasks.priority, query.priority));

  if (query.q) {
    // SQLite 的 LIKE 对 ASCII 不区分大小写，满足“英文不区分大小写”（FR-037）
    const pattern = `%${escapeLike(query.q)}%`;
    const like = (column: SQLWrapper) => sql`${column} like ${pattern} escape '\\'`;
    conditions.push(
      or(
        like(tasks.title),
        like(tasks.notes),
        exists(
          db
            .select({ one: sql`1` })
            .from(subtasks)
            .where(and(eq(subtasks.taskId, tasks.id), like(subtasks.title))),
        ),
      ),
    );
  }

  if (dueBounds) {
    conditions.push(
      and(gte(tasks.dueAt, new Date(dueBounds.start)), lt(tasks.dueAt, new Date(dueBounds.end))),
    );
  }

  return and(...conditions);
}

/**
 * 主列表（FR-016、036、037）：同一维度内为“或”，不同维度之间为“且”。
 * 默认 open 只含未完成任务，已完成任务进入 completed 分组（同样受除状态外的条件过滤）；
 * 状态筛选包含“已完成”时，已完成任务直接出现在 open 中，completed 为空。
 */
export async function listTasks(
  query: ListQuery = EMPTY_LIST_QUERY,
): Promise<{ open: TaskListItem[]; completed: TaskListItem[] }> {
  await connection();
  const now = new Date();
  const dueBounds = await dueRangeBounds(query.due, now);

  const rows = await selectList()
    .where(filterConditions(query, dueBounds))
    .orderBy(...ORDER_BY[query.sort]);
  const items = await enrich(rows, now);

  if (query.status.length > 0) {
    const statuses = new Set<DisplayStatus>(query.status);
    const open = items.filter((t) => statuses.has(t.displayStatus));
    const completed = statuses.has("done")
      ? []
      : items.filter((t) => t.displayStatus === "done").sort(byCompletedDesc);
    return { open, completed };
  }

  return {
    open: items.filter((t) => t.completedAt === null),
    completed: items.filter((t) => t.completedAt !== null).sort(byCompletedDesc),
  };
}

const byCompletedDesc = (a: TaskListItem, b: TaskListItem) =>
  b.completedAt!.getTime() - a.completedAt!.getTime();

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

export type DueReminder = {
  taskId: string;
  title: string;
  dueAt: Date;
  dueHasTime: boolean;
  remindAt: Date;
  /** 按用户时区格式化后的截止时间，用于提醒文案 */
  dueLabel: string;
};

const DAY = 24 * 60 * 60 * 1000;

/**
 * 应用内提醒（FR-022、research R7）：(a) 已到期但还没显示过的提醒；(b) 未来 24 小时内的提醒，
 * 由客户端定时显示。只取未完成、未删除的任务（补显示时任务已完成或已删除则不再提醒）。
 */
export async function getDueReminders(): Promise<DueReminder[]> {
  await connection();
  const now = new Date();
  const rows = await db
    .select({
      taskId: tasks.id,
      title: tasks.title,
      dueAt: tasks.dueAt,
      dueHasTime: tasks.dueHasTime,
      remindAt: tasks.remindAt,
    })
    .from(tasks)
    .where(
      and(
        isNull(tasks.completedAt),
        isNull(tasks.deletedAt),
        isNotNull(tasks.dueAt),
        isNotNull(tasks.remindAt),
        or(
          and(lte(tasks.remindAt, now), isNull(tasks.reminderSeenAt)),
          and(gt(tasks.remindAt, now), lte(tasks.remindAt, new Date(now.getTime() + DAY))),
        ),
      ),
    )
    .orderBy(asc(tasks.remindAt))
    .limit(50);

  const timeZone = await resolveTimeZone();
  return rows.map((r) => ({
    taskId: r.taskId,
    title: r.title,
    dueAt: r.dueAt!,
    dueHasTime: r.dueHasTime,
    remindAt: r.remindAt!,
    dueLabel: formatDue(r.dueAt!, r.dueHasTime, now, timeZone),
  }));
}

/** 侧栏“已延期”计数：未完成、未删除、不属于归档项目且已过截止时间（FR-011、020） */
export async function getOverdueCount(): Promise<number> {
  await connection();
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(tasks)
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .where(
      and(
        isNull(tasks.deletedAt),
        isNull(tasks.completedAt),
        lt(tasks.dueAt, new Date()),
        or(isNull(tasks.projectId), isNull(projects.archivedAt)),
      ),
    );
  return Number(row.count);
}
