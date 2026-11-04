import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

// 所有时间字段为 UTC 毫秒时间戳；显示时按用户时区换算（research R3）
const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);
const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });

export const projects = sqliteTable(
  "projects",
  {
    id: id(),
    name: text("name").notNull(),
    archivedAt: timestamp("archived_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("projects_name_uq").on(sql`${t.name} collate nocase`)],
);

export const tags = sqliteTable(
  "tags",
  {
    id: id(),
    name: text("name").notNull(),
    isPreset: integer("is_preset", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("tags_name_uq").on(sql`${t.name} collate nocase`)],
);

export const recurrenceRules = sqliteTable("recurrence_rules", {
  id: id(),
  frequency: text("frequency", { enum: ["daily", "weekly", "monthly"] }).notNull(),
  // 位掩码：bit0 = 周日 … bit6 = 周六；weekly 时必填且非 0
  weekdays: integer("weekdays"),
  // 1–31；monthly 时必填，不存在的日期落在当月最后一天（FR-026）
  monthDay: integer("month_day"),
  // 创建规则时的用户时区，用于计算下一次的日期与钟点
  timezone: text("timezone").notNull(),
  stoppedAt: timestamp("stopped_at"),
  createdAt: createdAt(),
});

export const tasks = sqliteTable(
  "tasks",
  {
    id: id(),
    title: text("title").notNull(),
    notes: text("notes").notNull().default(""),
    priority: text("priority", { enum: ["high", "medium", "low"] })
      .notNull()
      .default("low"),
    // 用户手动切换的状态；“已完成”看 completed_at，“已延期”由截止时间派生
    workflowStatus: text("workflow_status", { enum: ["todo", "in_progress"] })
      .notNull()
      .default("todo"),
    completedAt: timestamp("completed_at"),
    dueAt: timestamp("due_at"),
    // false = 只设了日期，此时 due_at 为当地当天 23:59:59.999，且不能设提醒（FR-021）
    dueHasTime: integer("due_has_time", { mode: "boolean" }).notNull().default(true),
    // 计划归属：本地日历日字符串 YYYY-MM-DD；plan_week 为该周周一（003 data-model）
    // 与截止时间完全独立：改计划日期不得触发 remind_at / reminder_seen_at / 重复规则（FR-003）
    planDay: text("plan_day"),
    planWeek: text("plan_week"),
    remindOffsetMin: integer("remind_offset_min"),
    // 冗余存储 due_at - offset，用于查询到期提醒
    remindAt: timestamp("remind_at"),
    reminderSeenAt: timestamp("reminder_seen_at"),
    projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
    recurrenceRuleId: text("recurrence_rule_id").references(() => recurrenceRules.id, {
      onDelete: "set null",
    }),
    // 由哪个实例完成后生成；撤销完成时用于回收自动生成的实例（research R6）
    generatedFromTaskId: text("generated_from_task_id").references(
      (): AnySQLiteColumn => tasks.id,
      { onDelete: "set null" },
    ),
    deletedAt: timestamp("deleted_at"),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`)
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("tasks_active_idx").on(t.deletedAt, t.completedAt, t.dueAt),
    index("tasks_remind_idx").on(t.remindAt),
    index("tasks_project_idx").on(t.projectId),
    // 日/周计划与周计划完成比例：plan_week 前缀可命中（003 R1）
    index("tasks_plan_idx").on(t.planWeek, t.planDay),
    // 不变式：有具体计划日就必须有归属周（周一由服务端推导，003 data-model）
    check("tasks_plan_chk", sql`${t.planDay} IS NULL OR ${t.planWeek} IS NOT NULL`),
    // 同一重复规则任一时刻至多一个未完成实例（FR-028）
    uniqueIndex("tasks_one_open_instance_uq")
      .on(t.recurrenceRuleId)
      .where(sql`recurrence_rule_id IS NOT NULL AND completed_at IS NULL AND deleted_at IS NULL`),
  ],
);

export const subtasks = sqliteTable(
  "subtasks",
  {
    id: id(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    completedAt: timestamp("completed_at"),
    // 从 0 开始；重排时整体重写该任务下的 position
    position: integer("position").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("subtasks_task_idx").on(t.taskId, t.position)],
);

export const taskTags = sqliteTable(
  "task_tags",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.tagId] }), index("task_tags_tag_idx").on(t.tagId)],
);

export type Task = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;
export type Subtask = typeof subtasks.$inferSelect;
export type NewSubtask = typeof subtasks.$inferInsert;
export type Tag = typeof tags.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type RecurrenceRule = typeof recurrenceRules.$inferSelect;
export type NewRecurrenceRule = typeof recurrenceRules.$inferInsert;
