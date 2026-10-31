import { z } from "zod";

export const TAG_NAME_MAX = 20;

export const tagNameSchema = z
  .string()
  .trim()
  .min(1, "请输入标签名")
  .max(TAG_NAME_MAX, `标签名不能超过 ${TAG_NAME_MAX} 个字符`);

export const createTagSchema = z.object({ name: tagNameSchema });

export const renameTagSchema = z.object({ id: z.uuid(), name: tagNameSchema });

export const deleteTagSchema = z.object({ id: z.uuid(), confirm: z.literal("1").optional() });
