"use server";

import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { db } from "@/db";
import { tags, taskTags, tasks } from "@/db/schema";
import { purgeExpiredTrash } from "@/features/tasks/trash";
import { fieldErrorsFrom, type FormState } from "@/lib/form";
import { createTagSchema, deleteTagSchema, renameTagSchema } from "./validation";

// 契约见 contracts/server-actions.md「tags」。id 通过隐藏字段传入（不与 useActionState 搭配 .bind）。
// TODO(auth): 接入登录后，在每个 action 内校验会话与资源归属

const INVALID = "请求无效";
const DUPLICATE = "标签已存在";

type TagValues = { name: string };
export type TagState = FormState<TagValues> & { tag?: { id: string; name: string } };

function done() {
  revalidatePath("/", "layout");
  after(() => purgeExpiredTrash());
}

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
};

/** 同名（不区分大小写）的其他标签是否存在 */
async function nameTaken(name: string, exceptId?: string) {
  const row = await db.query.tags.findFirst({
    columns: { id: true },
    where: and(
      sql`${tags.name} = ${name} collate nocase`,
      exceptId ? ne(tags.id, exceptId) : undefined,
    ),
  });
  return !!row;
}

export async function createTag(_prev: TagState, formData: FormData): Promise<TagState> {
  const values = { name: text(formData, "name") ?? "" };
  const parsed = createTagSchema.safeParse(values);
  if (!parsed.success) return { values, fieldErrors: fieldErrorsFrom(parsed.error) };
  if (await nameTaken(parsed.data.name)) return { values, fieldErrors: { name: [DUPLICATE] } };

  const [tag] = await db
    .insert(tags)
    .values({ name: parsed.data.name })
    .returning({ id: tags.id, name: tags.name });
  done();
  return { ok: true, tag };
}

export async function renameTag(_prev: TagState, formData: FormData): Promise<TagState> {
  const values = { name: text(formData, "name") ?? "" };
  const parsed = renameTagSchema.safeParse({ ...values, id: formData.get("id") });
  if (!parsed.success) {
    const errors = fieldErrorsFrom(parsed.error);
    return errors.id ? { formError: INVALID, values } : { values, fieldErrors: errors };
  }
  const { id, name } = parsed.data;
  if (await nameTaken(name, id)) return { values, fieldErrors: { name: [DUPLICATE] } };

  await db.update(tags).set({ name }).where(eq(tags.id, id));
  done();
  return { ok: true };
}

/** 有关联任务时先返回 needsConfirm（含受影响任务数）；确认后删除，关联经级联移除，任务保留 */
export async function deleteTag(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = deleteTagSchema.safeParse({
    id: formData.get("id"),
    confirm: formData.get("confirm") ?? undefined,
  });
  if (!parsed.success) return { formError: INVALID };
  const { id, confirm } = parsed.data;

  if (!confirm) {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)` })
      .from(taskTags)
      .innerJoin(tasks, eq(tasks.id, taskTags.taskId))
      .where(and(eq(taskTags.tagId, id), isNull(tasks.deletedAt)));
    if (Number(count) > 0) {
      return { needsConfirm: { kind: "delete-tag", count: Number(count) } };
    }
  }

  await db.delete(tags).where(eq(tags.id, id));
  done();
  return { ok: true };
}
