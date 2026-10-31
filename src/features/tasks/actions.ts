"use server";

import { randomUUID } from "node:crypto";

import { and, eq, gte, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { db } from "@/db";
import { tasks } from "@/db/schema";
import { fieldErrorsFrom, type FormState } from "@/lib/form";
import { purgeExpiredTrash, trashCutoff } from "./trash";
import { createTaskSchema, purgeConfirmSchema, taskIdSchema, updateTaskSchema } from "./validation";

// 契约见 contracts/server-actions.md。每个 action：Zod 校验全部输入 → 写库 →
// revalidatePath("/", "layout") → after(purgeExpiredTrash)；不返回原始数据库记录。
// TODO(auth): 接入登录后，在每个 action 内校验会话与资源归属

const INVALID = "请求无效";
const NOT_FOUND = "任务不存在或已被删除";

type TaskValues = { title: string; notes: string };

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

function done() {
  // 侧栏计数、列表、详情都依赖同一份数据，整体刷新（research R5）
  revalidatePath("/", "layout");
  after(() => purgeExpiredTrash());
}

async function findActiveTask(id: string) {
  return db.query.tasks.findFirst({
    columns: { id: true, completedAt: true },
    where: and(eq(tasks.id, id), isNull(tasks.deletedAt)),
  });
}

export async function createTask(
  _prev: CreateTaskState,
  formData: FormData,
): Promise<CreateTaskState> {
  const raw = {
    requestId: text(formData, "requestId"),
    title: text(formData, "title"),
    notes: text(formData, "notes"),
  };
  const values = { title: raw.title ?? "", notes: raw.notes ?? "" };
  const parsed = createTaskSchema.safeParse(raw);
  if (!parsed.success) {
    const errors = fieldErrorsFrom(parsed.error);
    if (errors.requestId) return { formError: INVALID, values, requestId: randomUUID() };
    return { values, fieldErrors: errors, requestId: raw.requestId };
  }

  const { requestId, title, notes } = parsed.data;
  // 主键冲突说明同一请求已经成功过（如响应丢失后再次提交），视为成功（FR-033）
  await db.insert(tasks).values({ id: requestId, title, notes }).onConflictDoNothing();
  done();
  return { ok: true, requestId: randomUUID() };
}

export async function updateTask(
  _prev: UpdateTaskState,
  formData: FormData,
): Promise<UpdateTaskState> {
  const raw = {
    id: text(formData, "id"),
    title: text(formData, "title"),
    notes: text(formData, "notes"),
  };
  const values = { title: raw.title ?? "", notes: raw.notes ?? "" };
  const parsed = updateTaskSchema.safeParse(raw);
  if (!parsed.success) {
    const errors = fieldErrorsFrom(parsed.error);
    if (errors.id) return { formError: INVALID, values };
    return { values, fieldErrors: errors };
  }

  const { id, title, notes } = parsed.data;
  if (!(await findActiveTask(id))) return { formError: NOT_FOUND, values };
  await db.update(tasks).set({ title, notes }).where(eq(tasks.id, id));
  done();
  return { ok: true };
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
    // 完成时取消未触发的提醒（FR-023）
    await db
      .update(tasks)
      .set({ completedAt: new Date(), remindAt: null })
      .where(eq(tasks.id, taskId.data));
  }
  done();
  return { ok: true };
}

/** 撤销完成：workflow_status 未改动，任务自然回到完成前的状态（FR-004） */
export async function uncompleteTask(id: string): Promise<void> {
  const taskId = taskIdSchema.safeParse(id);
  if (!taskId.success) return;
  await db
    .update(tasks)
    .set({ completedAt: null })
    .where(and(eq(tasks.id, taskId.data), isNull(tasks.deletedAt)));
  done();
}

export async function deleteTask(_prev: FormState, formData: FormData): Promise<FormState> {
  const taskId = taskIdSchema.safeParse(formData.get("id"));
  if (!taskId.success) return { formError: INVALID };
  if (!(await findActiveTask(taskId.data))) return { formError: NOT_FOUND };

  // 软删除进回收站（FR-005），并取消未触发的提醒（FR-023）
  await db
    .update(tasks)
    .set({ deletedAt: new Date(), remindAt: null })
    .where(eq(tasks.id, taskId.data));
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
  await db
    .update(tasks)
    .set({ deletedAt: null })
    .where(and(eq(tasks.id, taskId.data), gte(tasks.deletedAt, trashCutoff(new Date()))));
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
