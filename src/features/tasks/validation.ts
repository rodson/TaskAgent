import { z } from "zod";

// 任务相关的输入校验，前后端共用（宪章 II）。所有文本字段先 trim。

export const TASK_TITLE_MAX = 200;
export const TASK_NOTES_MAX = 5000;

export const taskIdSchema = z.uuid();

const titleSchema = z
  .string()
  .trim()
  .min(1, "请输入任务标题")
  .max(TASK_TITLE_MAX, `标题不能超过 ${TASK_TITLE_MAX} 个字符`);

const notesSchema = z
  .string()
  .trim()
  .max(TASK_NOTES_MAX, `备注不能超过 ${TASK_NOTES_MAX} 个字符`)
  .default("");

export const createTaskSchema = z.object({
  // 客户端提交的请求 id 即新任务 id，用于识别重复提交（FR-033）
  requestId: z.uuid(),
  title: titleSchema,
  notes: notesSchema,
});

export const updateTaskSchema = z.object({
  id: taskIdSchema,
  title: titleSchema,
  notes: notesSchema,
});

export const purgeConfirmSchema = z.object({
  confirm: z.literal("1"),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
