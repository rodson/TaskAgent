"use client";

import { useActionState, useId } from "react";

import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import { TaskRow } from "@/components/tasks/task-row";
import { setTaskPlan, type PlanFormState } from "@/features/planning/actions";
import { weekBounds } from "@/features/planning/calendar";
import { shortDayLabel } from "@/features/planning/format";
import { shiftPlanDate } from "@/features/planning/plan-url";
import type { PlanTaskItem } from "@/features/planning/queries";
import type { PlanContext } from "./types";

const initialState: PlanFormState = {};

const selectClass =
  "h-11 min-h-11 min-w-0 rounded-[10px] border border-border-strong bg-surface px-3 text-base outline-none focus:border-foreground";
const buttonClass =
  "min-h-11 shrink-0 rounded-full border border-border px-4 text-body hover:bg-hover active:bg-selected";

/**
 * 计划视图的任务行：复用 TaskRow 的完成/删除行为，追加一个无 JS 也能提交的
 * 「调整计划归属」表单（contracts/ui-plan.md、FR-009/012）。
 * 选项覆盖上一周 / 本周 / 下一周，满足「改到任一天（含跨周）」。
 */
export function PlanTaskRow({ task, ctx }: { task: PlanTaskItem; ctx: PlanContext }) {
  const [state, formAction] = useActionState(setTaskPlan, initialState);
  const guardOffline = useOfflineGuard();
  const uid = useId();

  const prevMonday = shiftPlanDate(ctx.monday, "week", -1);
  const nextMonday = shiftPlanDate(ctx.monday, "week", 1);
  const optionDays = Array.from(
    new Set([
      ...weekBounds(prevMonday, ctx.timeZone).days,
      ...weekBounds(ctx.monday, ctx.timeZone).days,
      ...weekBounds(nextMonday, ctx.timeZone).days,
      ...(task.planDay ? [task.planDay] : []),
    ]),
  ).sort();
  const weekOptions = Array.from(new Set([ctx.monday, task.planWeek ?? ctx.monday])).sort();

  const current = task.planDay
    ? `day:${task.planDay}`
    : task.planWeek
      ? `week:${task.planWeek}`
      : "none";

  return (
    <TaskRow
      task={task}
      completedAtLabel={task.completedAtLabel}
      extra={
        <form
          action={formAction}
          onSubmit={guardOffline}
          className="flex flex-wrap items-center gap-2 px-12 pb-2"
        >
          <input type="hidden" name="id" value={task.id} />
          <input type="hidden" name="returnDate" value={ctx.date} />
          <label htmlFor={uid} className="sr-only">
            {`计划归属：${task.title}`}
          </label>
          <select
            id={uid}
            name="planChoice"
            aria-label={`计划归属：${task.title}`}
            defaultValue={current}
            className={selectClass}
          >
            <option value="none">无计划</option>
            {weekOptions.map((monday) => (
              <option key={monday} value={`week:${monday}`}>
                {monday === ctx.monday ? "本周待安排" : `待安排（${shortDayLabel(monday)} 起）`}
              </option>
            ))}
            {optionDays.map((day) => (
              <option key={day} value={`day:${day}`}>
                {shortDayLabel(day)}
              </option>
            ))}
          </select>
          <button type="submit" aria-label={`保存计划：${task.title}`} className={buttonClass}>
            保存计划
          </button>
          {state.formError && (
            <p role="alert" className="w-full text-meta text-danger">
              {state.formError}
            </p>
          )}
        </form>
      }
    />
  );
}
