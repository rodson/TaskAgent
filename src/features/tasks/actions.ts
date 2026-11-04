"use server";

import { randomUUID } from "node:crypto";

import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
} from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { db } from "@/db";
import { projects, recurrenceRules, subtasks, tags, taskTags, tasks } from "@/db/schema";
import { fieldErrorsFrom, getAllUnique, type FormState } from "@/lib/form";
import { formatLocalDay, toWeekStart } from "@/features/planning/calendar";
import { parsePlanChoice } from "@/features/planning/format";
import { derivePlanWeek } from "@/features/planning/validation";
import {
  activeRule,
  hasOtherOpenInstance,
  reminderTime,
  ruleColumns,
  sameRule,
  shiftedRule,
  spawnNextInstance,
  type Tx,
} from "./recurring";
import { resolveSchedule } from "./schedule";
import { resolveTimeZone } from "./timezone";
import { purgeExpiredTrash, trashCutoff } from "./trash";
import {
  addSubtaskSchema,
  createTaskSchema,
  deleteScopeSchema,
  markRemindersSeenSchema,
  moveSubtaskSchema,
  purgeConfirmSchema,
  setSubtaskDoneSchema,
  SUBTASK_MAX,
  setWorkflowStatusSchema,
  taskIdSchema,
  updateSubtaskSchema,
  updateTaskSchema,
} from "./validation";

// 契约见 contracts/server-actions.md。每个 action：Zod 校验全部输入 → 写库 →
// revalidatePath("/", "layout") → after(purgeExpiredTrash)；不返回原始数据库记录。
// TODO(auth): 接入登录后，在每个 action 内校验会话与资源归属

const INVALID = "请求无效";
const NOT_FOUND = "任务不存在或已被删除";

type TaskValues = {
  title: string;
  notes: string;
  priority: string;
  projectId: string;
  tagIds: string[];
  workflowStatus: string;
  dueAt: string;
  dueHasTime: string;
  dueText: string;
  dueLocal: string;
  remindOffsetMin: string;
  remindAt: string;
  remindLocal: string;
  recurrence: string;
  weekdays: string[];
  monthDay: string;
  scope: string;
  planScope: string;
  planDay: string;
  planWeek: string;
};

const DUE_FIELD_NAMES = [
  "recurrence",
  "monthDay",
  "scope",
  "dueAt",
  "dueHasTime",
  "dueText",
  "dueLocal",
  "remindOffsetMin",
  "remindAt",
  "remindLocal",
] as const;

const PLAN_FIELD_NAMES = ["planScope", "planDay", "planWeek"] as const;
const ALL_FIELD_NAMES = [...DUE_FIELD_NAMES, ...PLAN_FIELD_NAMES] as const;

const PAST_DUE_WARNING = "截止时间早于当前时间";

export type CreateTaskState = FormState<TaskValues> & {
  /** 下一次提交使用的请求 id：成功时为新 id，失败时沿用本次的 id */
  requestId?: string;
};

export type UpdateTaskState = FormState<TaskValues>;

/** FormData 中的文本字段；缺失时为 undefined，便于套用 schema 默认值 */
function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

/** 新建与编辑共用的字段；空串的可选字段视为未设置 */
function readTaskFields(formData: FormData) {
  // 详情页用单个 <select name="planChoice"> 提交计划归属，展开成契约里的三个字段，
  // 保证无 JS 时同样可提交；显式给出 planScope 的表单（如 /plan 的 Composer）不受影响。
  const choice = parsePlanChoice(text(formData, "planChoice"));
  return {
    title: text(formData, "title"),
    notes: text(formData, "notes"),
    priority: text(formData, "priority") || undefined,
    projectId: text(formData, "projectId") || undefined,
    tagIds: getAllUnique(formData, "tagIds").filter(Boolean),
    workflowStatus: text(formData, "workflowStatus") || undefined,
    weekdays: getAllUnique(formData, "weekdays"),
    ...Object.fromEntries(ALL_FIELD_NAMES.map((name) => [name, text(formData, name)])),
    ...choice,
  } as {
    weekdays: string[];
    title?: string;
    notes?: string;
    priority?: string;
    projectId?: string;
    tagIds: string[];
    workflowStatus?: string;
  } & Partial<Record<(typeof DUE_FIELD_NAMES)[number], string>> &
    Partial<Record<(typeof PLAN_FIELD_NAMES)[number], string>>;
}

/** 校验失败时回填给表单的原始输入 */
function valuesOf(raw: ReturnType<typeof readTaskFields>): Partial<TaskValues> {
  return {
    title: raw.title ?? "",
    notes: raw.notes ?? "",
    priority: raw.priority ?? "low",
    projectId: raw.projectId ?? "",
    tagIds: raw.tagIds,
    workflowStatus: raw.workflowStatus,
    weekdays: raw.weekdays,
    ...Object.fromEntries(ALL_FIELD_NAMES.map((name) => [name, raw[name] ?? ""])),
  };
}

type PlanInput = { planScope?: "day" | "week" | "none"; planDay?: string; planWeek?: string };
type PlanColumns = { planDay: string | null; planWeek: string | null };

/**
 * 计划归属的两列取值（003 contracts/server-actions.md）。
 * 显式传 planScope 时按作用域归一；未提供时按 FR-004 从截止时间的当地日历日派生。
 * 与 resolveSchedule() 的 due/remind/重复规则链路完全无关（FR-003）。
 */
function planColumnsForCreate(input: PlanInput, dueAt: Date | null, timeZone: string): PlanColumns {
  if (input.planScope) {
    return derivePlanWeek({
      planScope: input.planScope,
      planDay: input.planDay,
      planWeek: input.planWeek,
    });
  }
  if (!dueAt) return { planDay: null, planWeek: null };
  const day = formatLocalDay(dueAt.getTime(), timeZone);
  return { planDay: day, planWeek: toWeekStart(day) };
}

function done() {
  // 侧栏计数、列表、详情都依赖同一份数据，整体刷新（research R5）
  revalidatePath("/", "layout");
  after(() => purgeExpiredTrash());
}

async function findActiveTask(id: string) {
  return db.query.tasks.findFirst({ where: and(eq(tasks.id, id), isNull(tasks.deletedAt)) });
}

/** 引用的标签与项目必须存在（否则外键约束会让写入失败） */
async function referencesExist(tagIds: string[], projectId: string | undefined) {
  if (projectId) {
    const project = await db.query.projects.findFirst({
      columns: { id: true },
      where: eq(projects.id, projectId),
    });
    if (!project) return false;
  }
  if (tagIds.length > 0) {
    const found = await db.select({ id: tags.id }).from(tags).where(inArray(tags.id, tagIds));
    if (found.length !== tagIds.length) return false;
  }
  return true;
}

/** 整体替换任务的标签 */
async function replaceTags(tx: Tx, taskId: string, tagIds: string[]) {
  await tx.delete(taskTags).where(eq(taskTags.taskId, taskId));
  if (tagIds.length > 0) {
    await tx.insert(taskTags).values(tagIds.map((tagId) => ({ taskId, tagId })));
  }
}

export async function createTask(
  _prev: CreateTaskState,
  formData: FormData,
): Promise<CreateTaskState> {
  const fields = readTaskFields(formData);
  const requestId = text(formData, "requestId");
  const values = valuesOf(fields);
  const parsed = createTaskSchema.safeParse({ ...fields, requestId });
  if (!parsed.success) {
    const errors = fieldErrorsFrom(parsed.error);
    if (
      errors.requestId ||
      errors.priority ||
      errors.projectId ||
      errors.planScope ||
      errors.planDay ||
      errors.planWeek
    ) {
      return { formError: INVALID, values, requestId: errors.requestId ? randomUUID() : requestId };
    }
    return { values, fieldErrors: errors, requestId };
  }

  const { title, notes, priority, projectId, tagIds, due, reminder, recurrence } = parsed.data;
  if (!(await referencesExist(tagIds, projectId))) {
    return { formError: INVALID, values, requestId };
  }
  const now = new Date();
  const scheduled = resolveSchedule(due, reminder, now, await resolveTimeZone());
  if (!scheduled.ok) return { values, fieldErrors: scheduled.fieldErrors, requestId };

  const { schedule } = scheduled;

  const timeZone = await resolveTimeZone();
  const plan = planColumnsForCreate(parsed.data, schedule.dueAt, timeZone);
  await db.transaction(async (tx) => {
    // 主键冲突说明同一请求已经成功过（如响应丢失后再次提交），视为成功（FR-033）
    const exists = await tx.query.tasks.findFirst({
      columns: { id: true },
      where: eq(tasks.id, parsed.data.requestId),
    });
    if (exists) return;

    let recurrenceRuleId: string | null = null;
    if (recurrence && schedule.dueAt) {
      const [rule] = await tx
        .insert(recurrenceRules)
        .values({ ...ruleColumns(recurrence), timezone: timeZone })
        .returning({ id: recurrenceRules.id });
      recurrenceRuleId = rule.id;
    }
    await tx.insert(tasks).values({
      id: parsed.data.requestId,
      title,
      notes,
      priority,
      projectId,
      ...schedule,
      ...plan,
      recurrenceRuleId,
    });
    await replaceTags(tx, parsed.data.requestId, tagIds);
  });
  done();
  return {
    ok: true,
    requestId: randomUUID(),
    // 截止时间设在过去：允许保存（用于补录），但给出提示（Edge Cases）
    warning: schedule.dueAt && schedule.dueAt < now ? PAST_DUE_WARNING : undefined,
  };
}

export async function updateTask(
  _prev: UpdateTaskState,
  formData: FormData,
): Promise<UpdateTaskState> {
  const fields = readTaskFields(formData);
  const values = valuesOf(fields);
  const parsed = updateTaskSchema.safeParse({ ...fields, id: text(formData, "id") });
  if (!parsed.success) {
    const errors = fieldErrorsFrom(parsed.error);
    if (
      errors.id ||
      errors.priority ||
      errors.projectId ||
      errors.workflowStatus ||
      errors.planScope ||
      errors.planDay ||
      errors.planWeek
    ) {
      return { formError: INVALID, values };
    }
    return { values, fieldErrors: errors };
  }

  const { id, title, notes, priority, projectId, tagIds, workflowStatus, due, reminder, scope } =
    parsed.data;
  const task = await findActiveTask(id);
  if (!task) return { formError: NOT_FOUND, values };
  if (!(await referencesExist(tagIds, projectId))) return { formError: INVALID, values };
  const now = new Date();
  const scheduled = resolveSchedule(due, reminder, now, await resolveTimeZone());
  if (!scheduled.ok) return { values, fieldErrors: scheduled.fieldErrors };
  const { schedule } = scheduled;
  // 计划字段缺省表示保持原值；显式给出时才归一为两列，且不触发提醒/重复规则重算（FR-003）
  const plan: PlanColumns | null = parsed.data.planScope
    ? derivePlanWeek({
        planScope: parsed.data.planScope,
        planDay: parsed.data.planDay,
        planWeek: parsed.data.planWeek,
      })
    : null;
  const dueChanged = schedule.dueAt?.getTime() !== task.dueAt?.getTime();
  const remindChanged = schedule.remindAt?.getTime() !== task.remindAt?.getTime();

  // 重复规则（FR-024、027）：清除截止时间同时解除重复
  const rule = await activeRule(db, task.recurrenceRuleId);
  const recurrence = schedule.dueAt ? parsed.data.recurrence : null;
  const ruleChanged = !!rule && !!recurrence && !sameRule(rule, recurrence);
  // 只有修改截止时间时才询问范围；直接修改规则本身不询问
  if (rule && recurrence && dueChanged && !ruleChanged && !scope) {
    return { values, needsConfirm: { kind: "recurring-scope" } };
  }
  const timeZone = await resolveTimeZone();

  await db.transaction(async (tx) => {
    await tx
      .update(tasks)
      .set({
        title,
        notes,
        priority,
        projectId: projectId ?? null,
        // 已完成任务的手动状态不可修改（FR-015）
        ...(workflowStatus && !task.completedAt ? { workflowStatus } : {}),
        ...schedule,
        ...(plan ?? {}),
        // 已完成任务不再触发提醒（Edge Cases）
        ...(task.completedAt ? { remindAt: null } : {}),
        // 提醒时刻变化后重新提醒
        ...(remindChanged ? { reminderSeenAt: null } : {}),
      })
      .where(eq(tasks.id, id));
    await replaceTags(tx, id, tagIds);

    if (rule && !recurrence) {
      // 取消重复：解除关联并停止规则
      await tx.update(tasks).set({ recurrenceRuleId: null }).where(eq(tasks.id, id));
      await tx
        .update(recurrenceRules)
        .set({ stoppedAt: now })
        .where(eq(recurrenceRules.id, rule.id));
    } else if (!rule && recurrence) {
      const [created] = await tx
        .insert(recurrenceRules)
        .values({ ...ruleColumns(recurrence), timezone: timeZone })
        .returning({ id: recurrenceRules.id });
      await tx.update(tasks).set({ recurrenceRuleId: created.id }).where(eq(tasks.id, id));
    } else if (rule && recurrence && ruleChanged) {
      await tx
        .update(recurrenceRules)
        .set(ruleColumns(recurrence))
        .where(eq(recurrenceRules.id, rule.id));
    } else if (rule && dueChanged && scope === "future" && task.dueAt && schedule.dueAt) {
      const shifted = shiftedRule(rule, task.dueAt, schedule.dueAt);
      // 每天规则无需调整
      if (Object.keys(shifted).length > 0) {
        await tx.update(recurrenceRules).set(shifted).where(eq(recurrenceRules.id, rule.id));
      }
    }
  });
  done();
  return {
    ok: true,
    warning: dueChanged && schedule.dueAt && schedule.dueAt < now ? PAST_DUE_WARNING : undefined,
  };
}

/** 手动在“待办”与“进行中”之间切换；已完成任务不受影响（FR-015）。普通表单 action，.bind 绑定 id */
export async function setWorkflowStatus(id: string, formData: FormData): Promise<void> {
  const taskId = taskIdSchema.safeParse(id);
  const parsed = setWorkflowStatusSchema.safeParse({ status: formData.get("status") });
  if (!taskId.success || !parsed.success) return;
  await db
    .update(tasks)
    .set({ workflowStatus: parsed.data.status })
    .where(and(eq(tasks.id, taskId.data), isNull(tasks.deletedAt), isNull(tasks.completedAt)));
  done();
}

// 供 useActionState 使用的 action 一律从 formData 读取 id（隐藏字段），不用 .bind 绑定：
// Next 16.4.3 中 useActionState + 绑定参数的 Server Action 在水合前（原生表单）提交时，
// 服务端渲染会陷入死循环。只用作普通表单 action 的（uncompleteTask、restoreTask）不受影响。

export async function completeTask(_prev: FormState, formData: FormData): Promise<FormState> {
  const taskId = taskIdSchema.safeParse(formData.get("id"));
  if (!taskId.success) return { formError: INVALID };

  const task = await findActiveTask(taskId.data);
  if (!task) return { formError: NOT_FOUND };
  if (!task.completedAt) {
    // 还有未完成的子任务时先确认，确认后一并完成（FR-032）
    const [{ open }] = await db
      .select({ open: count() })
      .from(subtasks)
      .where(and(eq(subtasks.taskId, task.id), isNull(subtasks.completedAt)));
    if (open > 0 && !purgeConfirmSchema.safeParse({ confirm: formData.get("confirm") }).success) {
      return { needsConfirm: { kind: "complete-with-open-subtasks", count: open } };
    }

    const completedAt = new Date();
    await db.transaction(async (tx) => {
      // 完成时取消未触发的提醒（FR-023）
      await tx.update(tasks).set({ completedAt, remindAt: null }).where(eq(tasks.id, task.id));
      await tx
        .update(subtasks)
        .set({ completedAt })
        .where(and(eq(subtasks.taskId, task.id), isNull(subtasks.completedAt)));
      // 重复任务：以实际完成时刻为起点生成下一次实例（FR-025）
      if (task.recurrenceRuleId) await spawnNextInstance(tx, task, completedAt);
    });
  }
  done();
  return { ok: true };
}

/** 撤销完成：workflow_status 未改动，任务自然回到完成前的状态（FR-004） */
export async function uncompleteTask(id: string): Promise<void> {
  const taskId = taskIdSchema.safeParse(id);
  if (!taskId.success) return;
  const task = await findActiveTask(taskId.data);
  if (!task?.completedAt) return;

  await db.transaction(async (tx) => {
    let recurrenceRuleId = task.recurrenceRuleId;
    if (recurrenceRuleId) {
      // 回收由本实例生成、尚未完成的下一次实例（research R6-4）
      await tx
        .delete(tasks)
        .where(
          and(
            eq(tasks.generatedFromTaskId, task.id),
            isNull(tasks.completedAt),
            isNull(tasks.deletedAt),
          ),
        );
      // 仍有其他未完成实例（如下一次已完成后又生成了新的）时转为普通任务（FR-028）
      if (await hasOtherOpenInstance(tx, recurrenceRuleId, task.id)) recurrenceRuleId = null;
    }
    await tx
      .update(tasks)
      .set({
        completedAt: null,
        recurrenceRuleId,
        // 重新启用提醒；已显示过的不会再弹出
        remindAt: reminderTime(task.dueAt, task.remindOffsetMin),
      })
      .where(eq(tasks.id, task.id));
  });
  done();
}

export async function deleteTask(_prev: FormState, formData: FormData): Promise<FormState> {
  const taskId = taskIdSchema.safeParse(formData.get("id"));
  if (!taskId.success) return { formError: INVALID };
  const task = await findActiveTask(taskId.data);
  if (!task) return { formError: NOT_FOUND };

  // 未完成的重复任务先让用户选择“仅删除本次”或“停止重复”（FR-027）
  const rule = task.completedAt ? null : await activeRule(db, task.recurrenceRuleId);
  const scope = deleteScopeSchema.safeParse(formData.get("scope"));
  if (rule && !scope.success) return { needsConfirm: { kind: "recurring-scope" } };

  const now = new Date();
  await db.transaction(async (tx) => {
    // 软删除进回收站（FR-005），并取消未触发的提醒（FR-023）
    await tx.update(tasks).set({ deletedAt: now, remindAt: null }).where(eq(tasks.id, task.id));
    if (rule && scope.data === "stop") {
      await tx
        .update(recurrenceRules)
        .set({ stoppedAt: now })
        .where(eq(recurrenceRules.id, rule.id));
    } else if (rule) {
      // 仅删除本次：以删除时刻为起点生成下一次实例（research R6-3）
      await spawnNextInstance(tx, task, now);
    }
  });
  done();

  // 无 JS（无法显示撤销 toast）或从详情页删除时，回到列表并显示带“撤销”的横幅（research R8）
  if (formData.get("nojs") === "1" || formData.get("from") === "detail") {
    redirect(`/?undo=${taskId.data}`);
  }
  return { ok: true };
}

/** 从回收站恢复；超过 30 天的任务视为已不存在 */
export async function restoreTask(id: string): Promise<void> {
  const taskId = taskIdSchema.safeParse(id);
  if (!taskId.success) return;
  const task = await db.query.tasks.findFirst({
    where: and(eq(tasks.id, taskId.data), gte(tasks.deletedAt, trashCutoff(new Date()))),
  });
  if (!task) return;

  await db.transaction(async (tx) => {
    let recurrenceRuleId = task.recurrenceRuleId;
    // 规则已停止或已有其他未完成实例时，作为普通任务恢复（FR-006 例外、FR-028）
    if (recurrenceRuleId && !task.completedAt) {
      const rule = await activeRule(tx, recurrenceRuleId);
      if (!rule || (await hasOtherOpenInstance(tx, recurrenceRuleId, task.id))) {
        recurrenceRuleId = null;
      }
    }
    await tx
      .update(tasks)
      .set({
        deletedAt: null,
        recurrenceRuleId,
        remindAt: task.completedAt ? null : reminderTime(task.dueAt, task.remindOffsetMin),
      })
      .where(eq(tasks.id, task.id));
  });
  done();
}

/** 彻底删除回收站中的任务；未确认时先返回 needsConfirm */
export async function purgeTask(_prev: FormState, formData: FormData): Promise<FormState> {
  const taskId = taskIdSchema.safeParse(formData.get("id"));
  if (!taskId.success) return { formError: INVALID };

  const inTrash = await db.query.tasks.findFirst({
    columns: { id: true },
    where: and(
      eq(tasks.id, taskId.data),
      isNotNull(tasks.deletedAt),
      gte(tasks.deletedAt, trashCutoff(new Date())),
    ),
  });
  if (!inTrash) return { formError: NOT_FOUND };
  if (!purgeConfirmSchema.safeParse({ confirm: formData.get("confirm") }).success) {
    return { needsConfirm: { kind: "purge-task" } };
  }

  // subtasks、task_tags 经 ON DELETE CASCADE 一并删除
  await db.delete(tasks).where(eq(tasks.id, taskId.data));
  done();
  return { ok: true };
}

/** 提醒在应用内显示后调用，此后不再显示（FR-022）。客户端直接调用，最多 50 个 id */
export async function markRemindersSeen(ids: string[]): Promise<void> {
  const parsed = markRemindersSeenSchema.safeParse(ids);
  if (!parsed.success || parsed.data.length === 0) return;
  await db
    .update(tasks)
    .set({ reminderSeenAt: new Date() })
    .where(and(inArray(tasks.id, parsed.data), isNull(tasks.reminderSeenAt)));
  // 不刷新页面：只影响下次读取，避免提醒弹出时整页重新渲染
}

// ── 子任务（FR-029–031）。父任务在回收站中时子任务不可修改 ──────────────────────

type SubtaskState = FormState<{ title: string }>;

/** 子任务及其父任务（父任务未删除时） */
async function findActiveSubtask(id: string) {
  const [row] = await db
    .select({ id: subtasks.id, taskId: subtasks.taskId, position: subtasks.position })
    .from(subtasks)
    .innerJoin(tasks, eq(tasks.id, subtasks.taskId))
    .where(and(eq(subtasks.id, id), isNull(tasks.deletedAt)));
  return row;
}

/** 追加到末尾；每个任务最多 100 个子任务 */
export async function addSubtask(_prev: SubtaskState, formData: FormData): Promise<SubtaskState> {
  const values = { title: text(formData, "title") ?? "" };
  const parsed = addSubtaskSchema.safeParse({ ...values, taskId: formData.get("taskId") });
  if (!parsed.success) {
    const errors = fieldErrorsFrom(parsed.error);
    return errors.taskId ? { formError: INVALID, values } : { values, fieldErrors: errors };
  }
  const { taskId, title } = parsed.data;
  if (!(await findActiveTask(taskId))) return { formError: NOT_FOUND, values };

  const [stats] = await db
    .select({ count: count(), last: sql<number | null>`max(${subtasks.position})` })
    .from(subtasks)
    .where(eq(subtasks.taskId, taskId));
  if (stats.count >= SUBTASK_MAX) {
    return { formError: `每个任务最多 ${SUBTASK_MAX} 个子任务`, values };
  }

  await db.insert(subtasks).values({ taskId, title, position: (stats.last ?? -1) + 1 });
  done();
  return { ok: true };
}

export async function updateSubtask(
  _prev: SubtaskState,
  formData: FormData,
): Promise<SubtaskState> {
  const values = { title: text(formData, "title") ?? "" };
  const parsed = updateSubtaskSchema.safeParse({ ...values, id: formData.get("id") });
  if (!parsed.success) {
    const errors = fieldErrorsFrom(parsed.error);
    return errors.id ? { formError: INVALID, values } : { values, fieldErrors: errors };
  }
  if (!(await findActiveSubtask(parsed.data.id))) return { formError: NOT_FOUND, values };

  await db
    .update(subtasks)
    .set({ title: parsed.data.title })
    .where(eq(subtasks.id, parsed.data.id));
  done();
  return { ok: true };
}

/** 设为指定的完成状态（而不是切换），重复提交不会把状态改回去（FR-033） */
export async function setSubtaskDone(id: string, formData: FormData): Promise<void> {
  const subtaskId = z.uuid().safeParse(id);
  const parsed = setSubtaskDoneSchema.safeParse({ done: formData.get("done") });
  if (!subtaskId.success || !parsed.success) return;
  if (!(await findActiveSubtask(subtaskId.data))) return;

  const markDone = parsed.data.done === "1";
  await db
    .update(subtasks)
    .set({ completedAt: markDone ? new Date() : null })
    .where(
      and(
        eq(subtasks.id, subtaskId.data),
        markDone ? isNull(subtasks.completedAt) : isNotNull(subtasks.completedAt),
      ),
    );
  done();
}

/** 物理删除本条子任务 */
export async function deleteSubtask(id: string): Promise<void> {
  const subtaskId = z.uuid().safeParse(id);
  if (!subtaskId.success) return;
  if (!(await findActiveSubtask(subtaskId.data))) return;
  await db.delete(subtasks).where(eq(subtasks.id, subtaskId.data));
  done();
}

/** 与相邻项交换位置（上移 / 下移按钮，键盘与无 JS 可用，FR-034）；已在首 / 末位时不变 */
export async function moveSubtask(id: string, formData: FormData): Promise<void> {
  const subtaskId = z.uuid().safeParse(id);
  const parsed = moveSubtaskSchema.safeParse({ direction: formData.get("direction") });
  if (!subtaskId.success || !parsed.success) return;
  const current = await findActiveSubtask(subtaskId.data);
  if (!current) return;

  const up = parsed.data.direction === "up";
  const [neighbour] = await db
    .select({ id: subtasks.id, position: subtasks.position })
    .from(subtasks)
    .where(
      and(
        eq(subtasks.taskId, current.taskId),
        up ? lt(subtasks.position, current.position) : gt(subtasks.position, current.position),
      ),
    )
    .orderBy(up ? desc(subtasks.position) : asc(subtasks.position))
    .limit(1);
  if (!neighbour) return;

  await db.transaction(async (tx) => {
    await tx
      .update(subtasks)
      .set({ position: neighbour.position })
      .where(eq(subtasks.id, current.id));
    await tx
      .update(subtasks)
      .set({ position: current.position })
      .where(eq(subtasks.id, neighbour.id));
  });
  done();
}
