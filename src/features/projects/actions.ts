"use server";

import { and, count, eq, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { db } from "@/db";
import { projects, tasks } from "@/db/schema";
import { purgeExpiredTrash } from "@/features/tasks/trash";
import { fieldErrorsFrom, type FormState } from "@/lib/form";
import {
  createProjectSchema,
  deleteProjectSchema,
  renameProjectSchema,
  setProjectArchivedSchema,
} from "./validation";

// 契约见 contracts/server-actions.md「projects」。
// TODO(auth): 接入登录后，在每个 action 内校验会话与资源归属

const INVALID = "请求无效";
const DUPLICATE = "项目已存在";

type ProjectValues = { name: string };
export type ProjectState = FormState<ProjectValues> & { project?: { id: string; name: string } };

function done() {
  revalidatePath("/", "layout");
  after(() => purgeExpiredTrash());
}

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
};

async function nameTaken(name: string, exceptId?: string) {
  const row = await db.query.projects.findFirst({
    columns: { id: true },
    where: and(
      sql`${projects.name} = ${name} collate nocase`,
      exceptId ? ne(projects.id, exceptId) : undefined,
    ),
  });
  return !!row;
}

export async function createProject(
  _prev: ProjectState,
  formData: FormData,
): Promise<ProjectState> {
  const values = { name: text(formData, "name") ?? "" };
  const parsed = createProjectSchema.safeParse(values);
  if (!parsed.success) return { values, fieldErrors: fieldErrorsFrom(parsed.error) };
  if (await nameTaken(parsed.data.name)) return { values, fieldErrors: { name: [DUPLICATE] } };

  const [project] = await db
    .insert(projects)
    .values({ name: parsed.data.name })
    .returning({ id: projects.id, name: projects.name });
  done();
  return { ok: true, project };
}

export async function renameProject(
  _prev: ProjectState,
  formData: FormData,
): Promise<ProjectState> {
  const values = { name: text(formData, "name") ?? "" };
  const parsed = renameProjectSchema.safeParse({ ...values, id: formData.get("id") });
  if (!parsed.success) {
    const errors = fieldErrorsFrom(parsed.error);
    return errors.id ? { formError: INVALID, values } : { values, fieldErrors: errors };
  }
  const { id, name } = parsed.data;
  if (await nameTaken(name, id)) return { values, fieldErrors: { name: [DUPLICATE] } };

  await db.update(projects).set({ name }).where(eq(projects.id, id));
  done();
  return { ok: true };
}

/** 归档 / 取消归档；无需反馈，作为普通表单 action 通过 .bind 绑定 id */
export async function setProjectArchived(id: string, formData: FormData): Promise<void> {
  const parsed = setProjectArchivedSchema.safeParse({ id, archived: formData.get("archived") });
  if (!parsed.success) return;
  await db
    .update(projects)
    .set({ archivedAt: parsed.data.archived === "1" ? new Date() : null })
    .where(eq(projects.id, parsed.data.id));
  done();
}

/** 有任务时先返回 needsConfirm；确认后删除，任务的 project_id 经 ON DELETE SET NULL 置空 */
export async function deleteProject(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = deleteProjectSchema.safeParse({
    id: formData.get("id"),
    confirm: formData.get("confirm") ?? undefined,
  });
  if (!parsed.success) return { formError: INVALID };
  const { id, confirm } = parsed.data;

  if (!confirm) {
    const [stats] = await db
      .select({ count: count() })
      .from(tasks)
      .where(and(eq(tasks.projectId, id), isNull(tasks.deletedAt)));
    if (stats.count > 0) return { needsConfirm: { kind: "delete-project", count: stats.count } };
  }

  await db.delete(projects).where(eq(projects.id, id));
  done();
  return { ok: true };
}
