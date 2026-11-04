import "server-only";

import { and, eq, gte, isNotNull, isNull, lt, type SQL } from "drizzle-orm";
import { connection } from "next/server";

import { db } from "@/db";
import { projects, tasks } from "@/db/schema";
import { enrich, listColumns, type ListRow, type TaskListItem } from "@/features/tasks/queries";
import { groupByLocalDay, localDayRange, reviewStats, toWeekStart, weekBounds } from "./calendar";
import { completedAtLabelOf, rangeLabel, shortDayLabel, weekdayLabel } from "./format";

// 计划与回顾的只读 DAL。返回值裁剪为界面所需字段（宪章 II、003 data-model「读模型」）。
// 所有读取都先 await connection()，调用方必须放在 <Suspense> 内（research R6）。

export type PlanTaskItem = TaskListItem & {
  /** 服务端按用户时区格式化后的完成时刻，如「09:20」；未完成任务为 undefined */
  completedAtLabel?: string;
};

export type DayPlanData = {
  day: string;
  weekdayLabel: string;
  tasks: PlanTaskItem[];
  total: number;
};

export type WeekPlanData = {
  monday: string;
  sunday: string;
  rangeLabel: string;
  days: {
    day: string;
    weekdayLabel: string;
    shortLabel: string;
    tasks: PlanTaskItem[];
    total: number;
  }[];
  unassigned: PlanTaskItem[];
  unassignedTotal: number;
};

export type DayReviewData = {
  day: string;
  weekdayLabel: string;
  tasks: PlanTaskItem[];
  completedTotal: number;
};

export type WeekReviewData = {
  monday: string;
  sunday: string;
  rangeLabel: string;
  days: {
    day: string;
    weekdayLabel: string;
    shortLabel: string;
    tasks: PlanTaskItem[];
    completedTotal: number;
  }[];
  completedTotal: number;
  plannedTotal: number;
  plannedDone: number;
  percent: number | null;
};

/** 共享基座：未删除的任务 + 复用主列表的批量补齐，避免 N+1 */
export async function planRows(extra: SQL | undefined): Promise<PlanTaskItem[]> {
  await connection();
  const now = new Date();
  const rows: ListRow[] = await db
    .select(listColumns)
    .from(tasks)
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .where(and(isNull(tasks.deletedAt), extra));
  return enrich(rows, now);
}

function withLabels(items: PlanTaskItem[], timeZone: string): PlanTaskItem[] {
  return items.map((item) =>
    item.completedAt
      ? { ...item, completedAtLabel: completedAtLabelOf(item.completedAt, timeZone) }
      : item,
  );
}

/** 日计划：按 plan_week + plan_day 双条件命中 tasks_plan_idx 前缀（US1、FR-007） */
export async function getDayPlan(day: string, timeZone: string): Promise<DayPlanData> {
  const items = await planRows(and(eq(tasks.planWeek, toWeekStart(day)), eq(tasks.planDay, day)));
  return {
    day,
    weekdayLabel: weekdayLabel(day),
    tasks: withLabels(items, timeZone),
    total: items.length,
  };
}

/** 周计划：一条查询取全周，7 天在 JS 里分组（含 0 的日期）与「待安排」（US2、FR-010/011） */
export async function getWeekPlan(monday: string, timeZone: string): Promise<WeekPlanData> {
  const bounds = weekBounds(monday, timeZone);
  const items = withLabels(await planRows(eq(tasks.planWeek, monday)), timeZone);
  const days = bounds.days.map((day) => {
    const dayItems = items.filter((item) => item.planDay === day);
    return {
      day,
      weekdayLabel: weekdayLabel(day),
      shortLabel: shortDayLabel(day),
      tasks: dayItems,
      total: dayItems.length,
    };
  });
  const unassigned = items.filter((item) => item.planDay === null);
  return {
    monday,
    sunday: bounds.days[6],
    rangeLabel: rangeLabel(monday, bounds.days[6]),
    days,
    unassigned,
    unassignedTotal: unassigned.length,
  };
}

/** 日回顾：只认 completed_at 的当地半开区间，与计划归属 / 截止时间无关（US3、FR-015/016） */
export async function getDayReview(day: string, timeZone: string): Promise<DayReviewData> {
  const { start, end } = localDayRange(day, timeZone);
  const items = await planRows(
    and(
      isNotNull(tasks.completedAt),
      gte(tasks.completedAt, new Date(start)),
      lt(tasks.completedAt, new Date(end)),
    ),
  );
  items.sort((a, b) => a.completedAt!.getTime() - b.completedAt!.getTime());
  return {
    day,
    weekdayLabel: weekdayLabel(day),
    tasks: withLabels(items, timeZone),
    completedTotal: items.length,
  };
}

/**
 * 周回顾（US4、FR-016/017）：一条范围查询 + 本地日分桶得到 7 天分布；
 * 「共完成 N 条」按完成时间归集，「计划完成 x/y」按 plan_week 归集，两者口径不同。
 */
export async function getWeekReview(monday: string, timeZone: string): Promise<WeekReviewData> {
  const bounds = weekBounds(monday, timeZone);
  const completed = await planRows(
    and(
      isNotNull(tasks.completedAt),
      gte(tasks.completedAt, new Date(bounds.start)),
      lt(tasks.completedAt, new Date(bounds.end)),
    ),
  );
  const grouped = groupByLocalDay(
    completed,
    (item) => item.completedAt!.getTime(),
    timeZone,
    bounds.days,
  );
  const days = bounds.days.map((day) => {
    const items = grouped.get(day) ?? [];
    return {
      day,
      weekdayLabel: weekdayLabel(day),
      shortLabel: shortDayLabel(day),
      tasks: withLabels(items, timeZone),
      completedTotal: items.length,
    };
  });

  const planned = await planRows(eq(tasks.planWeek, monday));
  const stats = reviewStats({
    completedTotal: completed.length,
    plannedTotal: planned.length,
    plannedDone: planned.filter((item) => item.completedAt !== null).length,
  });

  return {
    monday,
    sunday: bounds.days[6],
    rangeLabel: rangeLabel(monday, bounds.days[6]),
    days,
    ...stats,
  };
}
