"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";

import { DueFields, type Due } from "@/components/schedule/due-fields";
import {
  RecurrenceFields,
  type RecurrenceFieldsHandle,
  type RecurrenceValue,
} from "@/components/schedule/recurrence-fields";
import {
  ReminderFields,
  remindValueOf,
  type ReminderFieldsHandle,
  type RemindValue,
} from "@/components/schedule/reminder-fields";

import { useFormDraft } from "@/components/shell/use-form-draft";
import { useHydrated } from "@/components/shell/use-hydrated";
import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import {
  completeTask,
  deleteTask,
  uncompleteTask,
  updateTask,
  type UpdateTaskState,
} from "@/features/tasks/actions";
import type { TaskDetail } from "@/features/tasks/queries";
import { TASK_NOTES_MAX, TASK_TAGS_MAX, TASK_TITLE_MAX } from "@/features/tasks/validation";
import { shortDayLabel } from "@/features/planning/format";
import { decodeWeekdays } from "@/features/tasks/recurrence";
import type { FormState } from "@/lib/form";
import { ConfirmPanel } from "./confirm-panel";
import { SubtaskList } from "./subtask-list";

const initialState: UpdateTaskState = {};
const initialButtonState: FormState = {};

const fieldClass =
  "w-full rounded-[10px] border border-border-strong bg-surface px-4 text-base outline-none focus:border-foreground";
const buttonClass =
  "min-h-11 rounded-full border border-border px-4 text-body hover:bg-hover active:bg-selected";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-meta text-danger">
      {message}
    </p>
  );
}

type Option = { id: string; name: string };

export type DetailOptions = {
  tags: Option[];
  /** 计划归属选项（003）：任务当前所属周与该周的 7 个日历日 */
  plan: { monday: string; days: string[] };
  /** 未归档的项目，加上任务当前所属的归档项目（如有） */
  projects: Option[];
  /** 服务端按用户时区算好的截止时间与提醒预填值 */
  schedule: {
    dueLabel?: string;
    dueText?: string;
    dueLocal?: string;
    remindLocal?: string;
  };
};

const choiceClass =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border-strong px-4 text-body has-[:checked]:border-foreground has-[:checked]:bg-selected has-[:checked]:font-medium has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50";

function Choices({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="pb-1.5 text-meta font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

/** 编辑任务字段；输入框非受控，草稿暂存保证请求途中断网后可恢复修改（FR-035） */
function EditForm({ task, options }: { task: TaskDetail; options: DetailOptions }) {
  const [state, formAction, pending] = useActionState(updateTask, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const { restored, saveDraft, clearDraft } = useFormDraft(`task:${task.id}`, formRef);
  const guardOffline = useOfflineGuard();

  useEffect(() => {
    if (state.ok) clearDraft();
  }, [state, clearDraft]);

  const values = state.values ?? {};
  const priority = values.priority ?? task.priority;
  const workflowStatus = values.workflowStatus ?? task.workflowStatus;
  const projectId = values.projectId ?? task.projectId ?? "";
  const tagIds = values.tagIds ?? task.tags.map((t) => t.id);
  const completed = task.completedAt !== null;
  const initialDue = task.dueAt ? { at: task.dueAt, hasTime: task.dueHasTime } : null;
  const [due, setDue] = useState<Due | null>(initialDue);
  // 计划归属与截止时间是两个独立字段；单个 select 用 planChoice 编码，无 JS 也可提交（FR-003）
  const initialPlanChoice =
    task.planDay && options.plan.days.includes(task.planDay)
      ? `day:${task.planDay}`
      : task.planWeek === options.plan.monday
        ? `week:${options.plan.monday}`
        : "none";
  // Next 会把之前访问过的路由隐藏后保留在 DOM 中，固定 id 会重复，因此用 useId
  const uid = useId();
  const remindRef = useRef<ReminderFieldsHandle>(null);
  const repeatRef = useRef<RecurrenceFieldsHandle>(null);
  const hydrated = useHydrated();
  const [dismissed, setDismissed] = useState<UpdateTaskState | null>(null);
  const confirmingScope = state.needsConfirm?.kind === "recurring-scope" && dismissed !== state;
  const repeat: RecurrenceValue =
    values.recurrence !== undefined
      ? {
          frequency: values.recurrence as RecurrenceValue["frequency"],
          weekdays: (values.weekdays ?? []).map(Number),
          monthDay: values.monthDay ? Number(values.monthDay) : null,
        }
      : task.recurrence
        ? {
            frequency: task.recurrence.frequency,
            weekdays: decodeWeekdays(task.recurrence.weekdays),
            monthDay: task.recurrence.monthDay,
          }
        : { frequency: "", weekdays: [], monthDay: null };
  const titleError = state.fieldErrors?.title?.[0];
  const notesError = state.fieldErrors?.notes?.[0];
  const status = restored
    ? "已恢复未保存的修改"
    : state.ok
      ? state.warning
        ? `已保存，${state.warning}`
        : "已保存"
      : "";

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={(event) => {
        if (guardOffline(event)) saveDraft();
      }}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="id" defaultValue={task.id} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${uid}-title`} className="text-meta font-medium">
          标题
        </label>
        <input
          id={`${uid}-title`}
          name="title"
          required
          maxLength={TASK_TITLE_MAX}
          defaultValue={state.values?.title ?? task.title}
          autoComplete="off"
          aria-invalid={!!titleError}
          aria-describedby={titleError ? `${uid}-title-error` : undefined}
          className={`${fieldClass} min-h-11`}
        />
        <FieldError id={`${uid}-title-error`} message={titleError} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${uid}-notes`} className="text-meta font-medium">
          备注
        </label>
        <textarea
          id={`${uid}-notes`}
          name="notes"
          rows={5}
          maxLength={TASK_NOTES_MAX}
          defaultValue={state.values?.notes ?? task.notes}
          aria-invalid={!!notesError}
          aria-describedby={notesError ? `${uid}-notes-error` : undefined}
          className={`${fieldClass} py-3`}
        />
        <FieldError id={`${uid}-notes-error`} message={notesError} />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="pb-1.5 text-meta font-medium">计划归属（与截止时间独立）</legend>
        <label htmlFor={`${uid}-plan`} className="sr-only">
          计划归属
        </label>
        <select
          id={`${uid}-plan`}
          name="planChoice"
          defaultValue={initialPlanChoice}
          className={`${fieldClass} h-11 min-h-11`}
        >
          <option value="none">无计划</option>
          <option value={`week:${options.plan.monday}`}>本周待安排</option>
          {options.plan.days.map((day) => (
            <option key={day} value={`day:${day}`}>
              {shortDayLabel(day)}
            </option>
          ))}
        </select>
      </fieldset>
      <DueFields
        idPrefix={uid}
        initialDue={initialDue}
        initialLabel={options.schedule.dueLabel}
        defaultText={values.dueText ?? options.schedule.dueText}
        defaultLocal={values.dueLocal ?? options.schedule.dueLocal}
        error={state.fieldErrors?.dueText?.[0] ?? state.fieldErrors?.dueLocal?.[0]}
        onChange={(next) => {
          setDue(next);
          // 截止时间被清除或改为只设日期时同时清除提醒（FR-021）
          if (!next?.hasTime) remindRef.current?.clear();
          // 截止时间被清除时同时清除重复规则（FR-024）
          if (!next) repeatRef.current?.clear();
        }}
      />
      <RecurrenceFields
        ref={repeatRef}
        idPrefix={uid}
        enabled={!!due}
        defaultValue={repeat}
        due={due?.at ?? null}
        error={
          state.fieldErrors?.recurrence?.[0] ??
          state.fieldErrors?.weekdays?.[0] ??
          state.fieldErrors?.monthDay?.[0]
        }
      />
      <ReminderFields
        ref={remindRef}
        idPrefix={uid}
        enabled={!!due?.hasTime}
        defaultValue={
          (values.remindOffsetMin as RemindValue | undefined) ?? remindValueOf(task.remindOffsetMin)
        }
        defaultLocal={values.remindLocal ?? options.schedule.remindLocal}
        error={state.fieldErrors?.remindOffsetMin?.[0]}
      />
      <Choices legend="优先级">
        {(
          [
            ["high", "高"],
            ["medium", "中"],
            ["low", "低"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className={choiceClass}>
            <input
              type="radio"
              name="priority"
              value={value}
              defaultChecked={priority === value}
              className="size-4"
            />
            {label}
          </label>
        ))}
      </Choices>
      <Choices legend="状态">
        {(
          [
            ["todo", "待办"],
            ["in_progress", "进行中"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className={choiceClass}>
            <input
              type="radio"
              name="workflowStatus"
              value={value}
              defaultChecked={workflowStatus === value}
              disabled={completed}
              className="size-4"
            />
            {label}
          </label>
        ))}
        {completed && (
          <p className="w-full text-meta text-muted">任务已完成，撤销完成后才能修改状态。</p>
        )}
      </Choices>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${uid}-project`} className="text-meta font-medium">
          项目
        </label>
        <select
          id={`${uid}-project`}
          name="projectId"
          defaultValue={projectId}
          className={`${fieldClass} min-h-11`}
        >
          <option value="">无项目</option>
          {options.projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </div>
      <Choices legend={`标签（最多 ${TASK_TAGS_MAX} 个）`}>
        {options.tags.map((tag) => (
          <label key={tag.id} className={choiceClass}>
            <input
              type="checkbox"
              name="tagIds"
              value={tag.id}
              defaultChecked={tagIds.includes(tag.id)}
              className="size-4"
            />
            {tag.name}
          </label>
        ))}
        {options.tags.length === 0 && <p className="text-meta text-muted">还没有标签。</p>}
      </Choices>
      <FieldError id={`${uid}-tags-error`} message={state.fieldErrors?.tagIds?.[0]} />
      <FieldError id={`${uid}-form-error`} message={state.formError} />
      {confirmingScope && (
        <ConfirmPanel
          title="这是重复任务，截止时间的修改要应用到哪些？"
          description="“仅本次”只改这一次；“本次及以后”会按新的日期调整重复规则。"
          cancelHref={`/tasks/${task.id}`}
          onCancel={hydrated ? () => setDismissed(state) : undefined}
        >
          {/* 与“保存”同属本表单：点击后连同全部字段一起重新提交，并带上 scope */}
          <button type="submit" name="scope" value="this" className={buttonClass}>
            仅本次
          </button>
          <button type="submit" name="scope" value="future" className={buttonClass}>
            本次及以后
          </button>
        </ConfirmPanel>
      )}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-full bg-primary px-6 text-body font-medium text-primary-foreground active:opacity-80 disabled:opacity-40"
        >
          保存
        </button>
        <p role="status" className="text-meta text-muted">
          {status}
        </p>
      </div>
    </form>
  );
}

function CompleteForm({ task }: { task: TaskDetail }) {
  const [state, formAction, pending] = useActionState(completeTask, initialButtonState);
  const errorId = useId();
  const guardOffline = useOfflineGuard();
  const hydrated = useHydrated();
  const [dismissed, setDismissed] = useState<FormState | null>(null);
  const confirm = state.needsConfirm && dismissed !== state ? state.needsConfirm : undefined;
  return (
    <form action={formAction} onSubmit={guardOffline}>
      <input type="hidden" name="id" value={task.id} />
      <button type="submit" disabled={pending} className={buttonClass}>
        标记为已完成
      </button>
      <FieldError id={errorId} message={state.formError} />
      {confirm?.kind === "complete-with-open-subtasks" && (
        <div className="mt-2">
          <ConfirmPanel
            title={`还有 ${confirm.count} 个子任务未完成`}
            description="确认后父任务与所有子任务一并标记为已完成。"
            cancelHref={`/tasks/${task.id}`}
            onCancel={hydrated ? () => setDismissed(state) : undefined}
          >
            {/* 与“标记为已完成”同属本表单，带上 confirm=1 重新提交 */}
            <button type="submit" name="confirm" value="1" className={buttonClass}>
              全部完成
            </button>
          </ConfirmPanel>
        </div>
      )}
    </form>
  );
}

function DeleteForm({ task }: { task: TaskDetail }) {
  const [state, formAction, pending] = useActionState(deleteTask, initialButtonState);
  const errorId = useId();
  const guardOffline = useOfflineGuard();
  const hydrated = useHydrated();
  const [dismissed, setDismissed] = useState<FormState | null>(null);
  const confirmingScope = state.needsConfirm?.kind === "recurring-scope" && dismissed !== state;
  return (
    <form action={formAction} onSubmit={guardOffline}>
      <input type="hidden" name="id" value={task.id} />
      {/* 删除后回到列表，并显示带“撤销”的横幅 */}
      <input type="hidden" name="from" value="detail" />
      {!hydrated && <input type="hidden" name="nojs" value="1" />}
      <button type="submit" disabled={pending} className={`${buttonClass} text-danger`}>
        删除
      </button>
      <FieldError id={errorId} message={state.formError} />
      {confirmingScope && (
        <div className="mt-2">
          <ConfirmPanel
            title="删除重复任务"
            description="“仅删除本次”会照常生成下一次；“停止重复”之后不再生成。"
            cancelHref={`/tasks/${task.id}`}
            onCancel={hydrated ? () => setDismissed(state) : undefined}
          >
            <button type="submit" name="scope" value="this" className={buttonClass}>
              仅删除本次
            </button>
            <button
              type="submit"
              name="scope"
              value="stop"
              className={`${buttonClass} text-danger`}
            >
              停止重复
            </button>
          </ConfirmPanel>
        </div>
      )}
    </form>
  );
}

export function TaskDetailForm({ task, options }: { task: TaskDetail; options: DetailOptions }) {
  const guardOffline = useOfflineGuard();
  return (
    <div className="flex flex-col gap-6">
      <EditForm task={task} options={options} />
      {/* 子任务各自是独立的表单，不能嵌套在编辑表单里 */}
      <SubtaskList task={task} />
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        {task.completedAt ? (
          <form action={uncompleteTask.bind(null, task.id)} onSubmit={guardOffline}>
            <button type="submit" className={buttonClass}>
              标记为未完成
            </button>
          </form>
        ) : (
          <CompleteForm task={task} />
        )}
        <DeleteForm task={task} />
      </div>
    </div>
  );
}
