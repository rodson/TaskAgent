"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { db } from "@/db";
import { tasks } from "@/db/schema";
import { purgeExpiredTrash } from "@/features/tasks/trash";
import type { FormState } from "@/lib/form";
import { parsePlanChoice } from "./format";
import { derivePlanWeek, taskPlanSchema } from "./validation";

// 契约见 contracts/server-actions.md。写操作成功后一律 done() 整体失效（research R5）。
// TODO(auth): 接入登录后，在此校验会话与资源归属

const INVALID = "请求无效";
const NOT_FOUND = "任务不存在或已被删除";

export type PlanFormValues = {
  planScope: string;
  planDay: string;
  planWeek: string;
  returnDate: string;
};

export type PlanFormState = FormState<PlanFormValues>;

function done() {
  // 根 layout 级失效覆盖新增 /plan 路由；侧栏、列表、详情共用同一份数据
  revalidatePath("/", "layout");
  after(() => purgeExpiredTrash());
}

function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

/**
 * 只更新 plan_day / plan_week 两列（FR-009、FR-021）。计划归属与截止时间链路完全独立：
 * 不触碰 due_at、remind_at、reminder_seen_at 与重复规则，也不做跨周自动顺延（FR-014）。
 *
 * 表单可用单个 <select name="planChoice"> 提交（无 JS 可用），也可直接提交契约里的
 * planScope / planDay / planWeek 三个字段；两者最终都经 taskPlanSchema 校验。
 */
export async function setTaskPlan(
  _prev: PlanFormState,
  formData: FormData,
): Promise<PlanFormState> {
  const values: Partial<PlanFormValues> = {
    planScope: text(formData, "planScope") ?? "",
    planDay: text(formData, "planDay") ?? "",
    planWeek: text(formData, "planWeek") ?? "",
    returnDate: text(formData, "returnDate") ?? "",
  };

  const choice = parsePlanChoice(text(formData, "planChoice"));
  const input = choice ?? {
    planScope: text(formData, "planScope"),
    planDay: text(formData, "planDay"),
    planWeek: text(formData, "planWeek"),
  };
  const parsed = taskPlanSchema.safeParse(input);
  if (!parsed.success) return { formError: INVALID, values };

  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { formError: INVALID, values };

  const task = await db.query.tasks.findFirst({
    columns: { id: true },
    where: and(eq(tasks.id, id.data), isNull(tasks.deletedAt)),
  });
  if (!task) return { formError: NOT_FOUND, values };

  await db.update(tasks).set(derivePlanWeek(parsed.data)).where(eq(tasks.id, id.data));
  done();
  return { ok: true };
}
