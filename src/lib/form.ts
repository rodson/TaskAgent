import { z } from "zod";

// Server Action 的通用返回类型与 FormData 读取工具（contracts/server-actions.md「通用返回类型」）

export type ConfirmKind =
  | "purge-task"
  | "complete-with-open-subtasks"
  | "delete-tag"
  | "delete-project"
  | "recurring-scope";

export type FormState<V extends Record<string, unknown> = Record<string, unknown>> = {
  ok?: true;
  /** 校验失败时回填用户输入（FR-008） */
  values?: Partial<Record<keyof V, string>>;
  fieldErrors?: Partial<Record<keyof V, string[]>>;
  /** 非字段错误，如“任务不存在或已被删除” */
  formError?: string;
  /** 如“截止时间早于当前时间” */
  warning?: string;
  /** 需二次确认（research R2） */
  needsConfirm?: { kind: ConfirmKind; count?: number };
};

/** 文本字段：trim 后空串视为未设置 */
export function optionalText(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

/** 多值字段：getAll() 后只保留字符串并去重 */
export function getAllUnique(formData: FormData, key: string): string[] {
  const values = formData.getAll(key).filter((v): v is string => typeof v === "string");
  return [...new Set(values)];
}

export function fieldErrorsFrom(error: z.ZodError): Record<string, string[]> {
  return z.flattenError(error).fieldErrors as Record<string, string[]>;
}
