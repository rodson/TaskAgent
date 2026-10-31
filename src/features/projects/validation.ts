import { z } from "zod";

export const PROJECT_NAME_MAX = 50;

export const projectNameSchema = z
  .string()
  .trim()
  .min(1, "请输入项目名")
  .max(PROJECT_NAME_MAX, `项目名不能超过 ${PROJECT_NAME_MAX} 个字符`);

export const createProjectSchema = z.object({ name: projectNameSchema });

export const renameProjectSchema = z.object({ id: z.uuid(), name: projectNameSchema });

export const setProjectArchivedSchema = z.object({ id: z.uuid(), archived: z.enum(["1", "0"]) });

export const deleteProjectSchema = z.object({ id: z.uuid(), confirm: z.literal("1").optional() });
