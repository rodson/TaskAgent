import { z } from "zod";

import { planDaySchema, planScopeSchema, planWeekSchema } from "@/features/planning/validation";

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

export const PRIORITIES = ["high", "medium", "low"] as const;
export const WORKFLOW_STATUSES = ["todo", "in_progress"] as const;
export const DISPLAY_STATUSES = ["todo", "in_progress", "overdue", "done"] as const;
export const SORTS = ["due", "priority", "created"] as const;
export const DUE_RANGES = ["today", "week"] as const;
export const TASK_TAGS_MAX = 10;
export const SEARCH_MAX = 100;

export type Priority = (typeof PRIORITIES)[number];
export type Sort = (typeof SORTS)[number];
export type DueRange = (typeof DUE_RANGES)[number];

const unique = <T>(values: T[]) => [...new Set(values)];

const tagIdsSchema = z
  .array(z.uuid())
  .transform(unique)
  .pipe(z.array(z.uuid()).max(TASK_TAGS_MAX, `每个任务最多 ${TASK_TAGS_MAX} 个标签`));

// 新建与编辑共用的分类字段（FR-010、011、013）
const categoryFields = {
  priority: z.enum(PRIORITIES).default("low"),
  tagIds: tagIdsSchema.default([]),
  projectId: z.uuid().optional(),
};

export const REMIND_OFFSET_MAX = 525_600; // 365 天
export const DUE_TEXT_MAX = 50;

const localDateTime = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$/, "时间格式不正确");

/**
 * 截止时间与提醒的原始字段（contracts/server-actions.md）：
 * - 有 JS 时客户端提交已在预览中确认的 dueAt（ISO，或 "none" 表示清除）与 dueHasTime；
 * - 未水合时提交输入框文本 dueText 或日期时间选择器 dueLocal，由服务端按用户时区解析。
 * 优先级：dueAt > dueText > dueLocal；都为空 = 清除截止时间。
 * 提醒：remindOffsetMin 为提前的分钟数，或 "custom" 配合 remindAt（ISO）/ remindLocal。
 */
const dueFields = {
  dueAt: z.union([z.literal("none"), z.iso.datetime()]).optional(),
  dueHasTime: z.enum(["1", "0"]).optional(),
  dueText: z.string().trim().max(DUE_TEXT_MAX, "截止时间写法过长").optional(),
  dueLocal: localDateTime.optional(),
  remindOffsetMin: z
    .union([
      z.literal("custom"),
      z.coerce.number().int("提醒时间必须是整数分钟").min(0).max(REMIND_OFFSET_MAX),
    ])
    .optional(),
  remindAt: z.iso.datetime().optional(),
  remindLocal: localDateTime.optional(),
};

export const FREQUENCIES = ["daily", "weekly", "monthly"] as const;

// 重复规则（FR-024）：weekly 需选择星期（0 = 周日 … 6 = 周六），monthly 需选择日期
const recurrenceFields = {
  recurrence: z.enum(FREQUENCIES).optional(),
  weekdays: z
    .array(z.coerce.number().int().min(0).max(6))
    .transform((days) => unique(days).sort((a, b) => a - b))
    .optional(),
  monthDay: z.coerce.number().int().min(1).max(31).optional(),
};

export type RecurrenceInput = {
  frequency: (typeof FREQUENCIES)[number];
  weekdays: number[];
  monthDay: number | null;
} | null;

/**
 * 计划归属（003 FR-002/003）：与截止时间完全独立，空串视为未设置。
 * - createTask：未提供计划字段但有截止时间时，由 action 按 dueAt 的当地日期派生（FR-004）；
 * - updateTask：未提供计划字段表示保持原值不变。
 */
const planFields = {
  planScope: planScopeSchema.optional(),
  planDay: planDaySchema.optional(),
  planWeek: planWeekSchema.optional(),
};

type PlanRaw = {
  planScope?: "day" | "week" | "none";
  planDay?: string;
  planWeek?: string;
};

/** 计划字段的跨字段校验：具体日期与归属周不得由客户端同时指定，周一由服务端推导 */
function checkPlan(raw: DueRaw & PlanRaw, ctx: z.RefinementCtx) {
  const { planScope, planDay, planWeek } = raw;
  if (!planScope) return;
  if (planScope === "day") {
    if (!planDay) {
      ctx.addIssue({ code: "custom", path: ["planScope"], message: "请选择计划日期" });
    }
    if (planWeek) {
      ctx.addIssue({ code: "custom", path: ["planWeek"], message: "归属周由计划日期推导" });
    }
  } else if (planScope === "week") {
    if (!planWeek) {
      ctx.addIssue({ code: "custom", path: ["planScope"], message: "请选择归属周" });
    }
    if (planDay) {
      ctx.addIssue({ code: "custom", path: ["planDay"], message: "待安排任务不能指定具体日期" });
    }
  } else if (planDay || planWeek) {
    ctx.addIssue({ code: "custom", path: ["planScope"], message: "无计划时不能带日期" });
  }
}

/** 修改重复任务截止时间的范围（FR-027） */
export const editScopeSchema = z.enum(["this", "future"]);
/** 删除重复任务的范围（FR-027） */
export const deleteScopeSchema = z.enum(["this", "stop"]);

export type DueInput =
  | { kind: "at"; at: Date; hasTime: boolean }
  | { kind: "text"; text: string }
  | { kind: "local"; local: string }
  | { kind: "none" };

export type ReminderInput =
  | { kind: "offset"; minutes: number }
  | { kind: "at"; at: Date }
  | { kind: "local"; local: string }
  | { kind: "none" };

type DueRaw = { [K in keyof typeof dueFields]?: z.output<(typeof dueFields)[K]> } & {
  [K in keyof typeof recurrenceFields]?: z.output<(typeof recurrenceFields)[K]>;
};

function toDue(raw: DueRaw): DueInput {
  if (raw.dueAt === "none") return { kind: "none" };
  if (raw.dueAt) return { kind: "at", at: new Date(raw.dueAt), hasTime: raw.dueHasTime !== "0" };
  if (raw.dueText) return { kind: "text", text: raw.dueText };
  if (raw.dueLocal) return { kind: "local", local: raw.dueLocal };
  return { kind: "none" };
}

function toReminder(raw: DueRaw): ReminderInput {
  if (raw.remindOffsetMin === undefined) return { kind: "none" };
  if (raw.remindOffsetMin !== "custom") return { kind: "offset", minutes: raw.remindOffsetMin };
  if (raw.remindAt) return { kind: "at", at: new Date(raw.remindAt) };
  if (raw.remindLocal) return { kind: "local", local: raw.remindLocal };
  return { kind: "none" };
}

/** 提醒只能设在有具体时刻的截止时间上（FR-021）；文本输入的 hasTime 要等服务端解析后再检查 */
function checkReminder(raw: DueRaw, ctx: z.RefinementCtx) {
  checkRecurrence(raw, ctx);
  const reminder = toReminder(raw);
  if (reminder.kind === "none") return;
  const due = toDue(raw);
  if (due.kind === "none") {
    ctx.addIssue({ code: "custom", path: ["remindOffsetMin"], message: "请先设置截止时间" });
  } else if (due.kind === "at" && !due.hasTime) {
    ctx.addIssue({
      code: "custom",
      path: ["remindOffsetMin"],
      message: REMINDER_NEEDS_TIME,
    });
  }
}

export const REMINDER_NEEDS_TIME = "只设日期的任务不能设置提醒";

/** 重复规则需要截止时间（FR-024），并且每周 / 每月规则要选好星期或日期 */
function checkRecurrence(raw: DueRaw, ctx: z.RefinementCtx) {
  if (!raw.recurrence) return;
  if (toDue(raw).kind === "none") {
    ctx.addIssue({ code: "custom", path: ["recurrence"], message: "请先设置截止时间" });
  }
  if (raw.recurrence === "weekly" && !raw.weekdays?.length) {
    ctx.addIssue({ code: "custom", path: ["weekdays"], message: "请选择每周的哪几天" });
  }
  if (raw.recurrence === "monthly" && raw.monthDay === undefined) {
    ctx.addIssue({ code: "custom", path: ["monthDay"], message: "请选择每月的哪一天" });
  }
}

function toRecurrence(raw: DueRaw): RecurrenceInput {
  if (!raw.recurrence) return null;
  return {
    frequency: raw.recurrence,
    weekdays: raw.recurrence === "weekly" ? (raw.weekdays ?? []) : [],
    monthDay: raw.recurrence === "monthly" ? (raw.monthDay ?? null) : null,
  };
}

const DUE_KEYS = new Set([
  ...Object.keys(dueFields),
  "recurrence",
  "monthDay",
  ...Object.keys(planFields),
]);

/** 截止时间与提醒字段中的空串视为未设置（如未选择的日期时间输入框） */
const blankToUndefined = (value: unknown) =>
  value && typeof value === "object"
    ? Object.fromEntries(
        Object.entries(value).filter(
          ([k, v]) => !(DUE_KEYS.has(k) && (v === "" || v === undefined)),
        ),
      )
    : value;

/** 把截止时间与提醒的原始字段收拢为 due / reminder 两个结果 */
function splitDue<T extends DueRaw>(data: T) {
  const {
    dueAt,
    dueHasTime,
    dueText,
    dueLocal,
    remindOffsetMin,
    remindAt,
    remindLocal,
    recurrence,
    weekdays,
    monthDay,
    ...rest
  } = data;
  const raw = { dueAt, dueHasTime, dueText, dueLocal, remindOffsetMin, remindAt, remindLocal };
  const repeat = { recurrence, weekdays, monthDay };
  return {
    ...rest,
    due: toDue(raw),
    reminder: toReminder(raw),
    recurrence: toRecurrence(repeat),
  };
}

export const createTaskSchema = z.preprocess(
  blankToUndefined,
  z
    .object({
      // 客户端提交的请求 id 即新任务 id，用于识别重复提交（FR-033）
      requestId: z.uuid(),
      title: titleSchema,
      notes: notesSchema,
      ...categoryFields,
      ...dueFields,
      ...recurrenceFields,
      ...planFields,
    })
    .superRefine(checkReminder)
    .superRefine(checkPlan)
    .transform(splitDue),
);

export const updateTaskSchema = z.preprocess(
  blankToUndefined,
  z
    .object({
      id: taskIdSchema,
      title: titleSchema,
      notes: notesSchema,
      ...categoryFields,
      // 已完成的任务忽略此字段（FR-015）
      workflowStatus: z.enum(WORKFLOW_STATUSES).optional(),
      // 重复任务修改截止时间时必填，缺失时由 action 返回 needsConfirm（FR-027）
      scope: editScopeSchema.optional(),
      ...dueFields,
      ...recurrenceFields,
      ...planFields,
    })
    .superRefine(checkReminder)
    .superRefine(checkPlan)
    .transform(splitDue),
);

export const markRemindersSeenSchema = z.array(z.uuid()).max(50);

export const setWorkflowStatusSchema = z.object({ status: z.enum(WORKFLOW_STATUSES) });

/** 把 searchParams 中的单值/多值统一成数组，只保留合法且不重复的值 */
function manyOf<T extends string>(isValid: (v: unknown) => v is T) {
  return z
    .unknown()
    .optional()
    .transform((v) => unique((Array.isArray(v) ? v : v === undefined ? [] : [v]).filter(isValid)));
}

const isUuid = (v: unknown): v is string => z.uuid().safeParse(v).success;
const isOneOf =
  <T extends string>(values: readonly T[]) =>
  (v: unknown): v is T =>
    typeof v === "string" && (values as readonly string[]).includes(v);
const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);

/**
 * 主列表 URL 参数（contracts/routes.md）。非法值静默忽略、按未设置处理；
 * 关键词超过 100 字符时截断；未知参数不属于筛选条件，直接丢弃。
 */
export const listQuerySchema = z.object({
  q: z
    .unknown()
    .optional()
    .transform((v) => {
      const q = first(v);
      if (typeof q !== "string" || q.trim() === "") return undefined;
      return q.trim().slice(0, SEARCH_MAX);
    }),
  tag: manyOf(isUuid),
  project: z
    .unknown()
    .optional()
    .transform((v) => {
      const id = first(v);
      return isUuid(id) ? id : undefined;
    }),
  priority: manyOf(isOneOf(PRIORITIES)),
  status: manyOf(isOneOf(DISPLAY_STATUSES)),
  sort: z
    .unknown()
    .optional()
    .transform((v): Sort => {
      const sort = first(v);
      return isOneOf(SORTS)(sort) ? sort : "due";
    }),
  due: z
    .unknown()
    .optional()
    .transform((v): DueRange | undefined => {
      const due = first(v);
      return isOneOf(DUE_RANGES)(due) ? due : undefined;
    }),
});

export type ListQuery = z.infer<typeof listQuerySchema>;
export const EMPTY_LIST_QUERY: ListQuery = listQuerySchema.parse({});

export const purgeConfirmSchema = z.object({
  confirm: z.literal("1"),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

// 子任务（FR-029）：只有一层，标题 1–200 字符
export const SUBTASK_MAX = 100;

export const subtaskTitleSchema = z
  .string()
  .trim()
  .min(1, "请输入子任务标题")
  .max(TASK_TITLE_MAX, `子任务标题不能超过 ${TASK_TITLE_MAX} 个字符`);

export const addSubtaskSchema = z.object({ taskId: taskIdSchema, title: subtaskTitleSchema });
export const updateSubtaskSchema = z.object({ id: z.uuid(), title: subtaskTitleSchema });
export const moveSubtaskSchema = z.object({ direction: z.enum(["up", "down"]) });
export const setSubtaskDoneSchema = z.object({ done: z.enum(["1", "0"]) });
