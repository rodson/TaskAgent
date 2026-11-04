import "server-only";
import { randomUUID } from "node:crypto";

import { TZDate } from "@date-fns/tz";
import { and, asc, eq, isNull, ne } from "drizzle-orm";

import type { db } from "@/db";
import {
  recurrenceRules,
  subtasks,
  taskTags,
  tasks,
  type RecurrenceRule,
  type Task,
} from "@/db/schema";
import { encodeWeekdays, nextOccurrence } from "./recurrence";
import type { RecurrenceInput } from "./validation";

// 重复任务实例的生命周期（data-model「生命周期规则」、research R6）。
// 不放进 "use server" 的 actions.ts，避免被暴露为可调用的 action。

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** 事务内外都可用的查询入口 */
type Executor = typeof db | Tx;

/** 规则存在且未停止时返回规则 */
export async function activeRule(
  tx: Executor,
  ruleId: string | null,
): Promise<RecurrenceRule | null> {
  if (!ruleId) return null;
  const rule = await tx.query.recurrenceRules.findFirst({ where: eq(recurrenceRules.id, ruleId) });
  return rule && !rule.stoppedAt ? rule : null;
}

/** 规则下除 exceptId 外是否还有未完成、未删除的实例（FR-028） */
export async function hasOtherOpenInstance(tx: Executor, ruleId: string, exceptId: string) {
  const other = await tx.query.tasks.findFirst({
    columns: { id: true },
    where: and(
      eq(tasks.recurrenceRuleId, ruleId),
      isNull(tasks.completedAt),
      isNull(tasks.deletedAt),
      ne(tasks.id, exceptId),
    ),
  });
  return !!other;
}

/**
 * 以 from（完成或删除时刻）为起点生成下一次实例（FR-025）：复制标题、备注、优先级、项目、
 * 标签、提醒提前量与子任务结构（子任务全部未完成），状态重置为待办。规则已停止或已有其他
 * 未完成实例时不生成。
 */
export async function spawnNextInstance(tx: Tx, source: Task, from: Date): Promise<void> {
  const rule = await activeRule(tx, source.recurrenceRuleId);
  if (!rule || !source.dueAt) return;
  if (await hasOtherOpenInstance(tx, rule.id, source.id)) return;

  const dueAt = nextOccurrence(rule, from, source.dueHasTime);
  const id = randomUUID();
  await tx.insert(tasks).values({
    id,
    title: source.title,
    notes: source.notes,
    priority: source.priority,
    workflowStatus: "todo",
    projectId: source.projectId,
    dueAt,
    dueHasTime: source.dueHasTime,
    // 计划归属是「用户主动安排到某一天」的意图，不继承也不按 due_at 重算（003 R7）
    planDay: null,
    planWeek: null,
    remindOffsetMin: source.remindOffsetMin,
    remindAt: reminderTime(dueAt, source.remindOffsetMin),
    recurrenceRuleId: rule.id,
    generatedFromTaskId: source.id,
  });

  const tagRows = await tx
    .select({ tagId: taskTags.tagId })
    .from(taskTags)
    .where(eq(taskTags.taskId, source.id));
  if (tagRows.length > 0) {
    await tx.insert(taskTags).values(tagRows.map(({ tagId }) => ({ taskId: id, tagId })));
  }

  const subtaskRows = await tx
    .select({ title: subtasks.title, position: subtasks.position })
    .from(subtasks)
    .where(eq(subtasks.taskId, source.id))
    .orderBy(asc(subtasks.position));
  if (subtaskRows.length > 0) {
    await tx.insert(subtasks).values(subtaskRows.map((s) => ({ ...s, taskId: id })));
  }
}

export function reminderTime(dueAt: Date | null, offsetMin: number | null): Date | null {
  return dueAt && offsetMin !== null ? new Date(dueAt.getTime() - offsetMin * 60_000) : null;
}

/** 表单中的规则 → 数据库字段 */
export function ruleColumns(input: NonNullable<RecurrenceInput>) {
  return {
    frequency: input.frequency,
    weekdays: input.frequency === "weekly" ? encodeWeekdays(input.weekdays) : null,
    monthDay: input.frequency === "monthly" ? input.monthDay : null,
  };
}

export function sameRule(rule: RecurrenceRule, input: NonNullable<RecurrenceInput>) {
  const next = ruleColumns(input);
  return (
    rule.frequency === next.frequency &&
    rule.weekdays === next.weekdays &&
    rule.monthDay === next.monthDay
  );
}

/**
 * “本次及以后”修改截止时间时按新截止日期调整规则（FR-027、data-model「编辑范围」）：
 * 每周规则把原截止日的星期替换为新截止日的星期，每月规则改为新截止日的日号，每天规则不变。
 */
export function shiftedRule(rule: RecurrenceRule, oldDue: Date, newDue: Date) {
  const before = new TZDate(oldDue, rule.timezone);
  const after = new TZDate(newDue, rule.timezone);
  switch (rule.frequency) {
    case "weekly": {
      const mask = rule.weekdays ?? 0;
      return { weekdays: (mask & ~(1 << before.getDay())) | (1 << after.getDay()) };
    }
    case "monthly":
      return { monthDay: after.getDate() };
    case "daily":
      return {};
  }
}
