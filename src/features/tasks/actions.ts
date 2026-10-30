"use server";

import { eq, not } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { tasks } from "@/db/schema";
import { createTaskSchema, taskIdSchema } from "./validation";

// TODO(auth): 接入登录后，在每个 action 内校验会话与资源归属

export type CreateTaskState = {
  title?: string;
  errors?: { title?: string[] };
};

export async function createTask(
  _prev: CreateTaskState,
  formData: FormData,
): Promise<CreateTaskState> {
  const title = formData.get("title");
  const parsed = createTaskSchema.safeParse({ title });
  if (!parsed.success) {
    return {
      title: typeof title === "string" ? title : undefined,
      errors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  await db.insert(tasks).values({ title: parsed.data.title });
  revalidatePath("/");
  return {};
}

export async function toggleTask(id: string) {
  const taskId = taskIdSchema.parse(id);
  await db
    .update(tasks)
    .set({ completed: not(tasks.completed) })
    .where(eq(tasks.id, taskId));
  revalidatePath("/");
}

export async function deleteTask(id: string) {
  const taskId = taskIdSchema.parse(id);
  await db.delete(tasks).where(eq(tasks.id, taskId));
  revalidatePath("/");
}
