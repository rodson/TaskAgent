import { z } from "zod";

export const TASK_TITLE_MAX = 200;

export const createTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "请输入任务标题")
    .max(TASK_TITLE_MAX, `标题不能超过 ${TASK_TITLE_MAX} 个字符`),
});

export const taskIdSchema = z.uuid();

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
