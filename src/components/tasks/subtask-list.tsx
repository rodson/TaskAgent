"use client";

import { useActionState, useId } from "react";

import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import { Icon } from "@/components/ui/icon";
import {
  addSubtask,
  deleteSubtask,
  moveSubtask,
  setSubtaskDone,
  updateSubtask,
} from "@/features/tasks/actions";
import type { TaskDetail } from "@/features/tasks/queries";
import { TASK_TITLE_MAX } from "@/features/tasks/validation";
import type { FormState } from "@/lib/form";

type Subtask = TaskDetail["subtasks"][number];
type SubtaskState = FormState<{ title: string }>;

const iconButton =
  "flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover active:bg-selected disabled:opacity-30";
const inputClass =
  "min-h-11 min-w-0 flex-1 rounded-[10px] border border-transparent bg-transparent px-2 text-base outline-none hover:border-border focus:border-border-strong";

function SubtaskRow({ subtask, first, last }: { subtask: Subtask; first: boolean; last: boolean }) {
  const [state, renameAction, renaming] = useActionState<SubtaskState, FormData>(updateSubtask, {});
  const guardOffline = useOfflineGuard();
  const error = state.fieldErrors?.title?.[0] ?? state.formError;
  const inputId = `subtask-${subtask.id}`;

  return (
    <li className="flex flex-col">
      <div className="flex items-center gap-0.5">
        {/* 提交目标状态而不是“切换”，重复提交不会把状态改回去（FR-033） */}
        <form action={setSubtaskDone.bind(null, subtask.id)} onSubmit={guardOffline}>
          <input type="hidden" name="done" value={subtask.done ? "0" : "1"} />
          <button
            type="submit"
            aria-label={`${subtask.done ? "标记子任务为未完成" : "标记子任务为已完成"}：${subtask.title}`}
            aria-pressed={subtask.done}
            className={iconButton}
          >
            <span
              className={`flex size-5 items-center justify-center rounded-md border-[1.5px] ${subtask.done ? "border-primary bg-primary text-primary-foreground" : "border-border-strong"}`}
            >
              {subtask.done && <Icon name="check" size="sm" className="check-draw size-3.5" />}
            </span>
          </button>
        </form>
        <form action={renameAction} onSubmit={guardOffline} className="flex min-w-0 flex-1">
          <input type="hidden" name="id" value={subtask.id} />
          <label htmlFor={inputId} className="sr-only">
            子任务标题：{subtask.title}
          </label>
          <input
            id={inputId}
            name="title"
            required
            maxLength={TASK_TITLE_MAX}
            defaultValue={state.values?.title ?? subtask.title}
            disabled={renaming}
            aria-invalid={!!error}
            aria-describedby={error ? `${inputId}-error` : undefined}
            // 失去焦点且有改动时保存；回车也会提交本表单
            onBlur={(e) => {
              if (e.currentTarget.value.trim() !== subtask.title)
                e.currentTarget.form?.requestSubmit();
            }}
            className={`${inputClass} ${subtask.done ? "text-muted line-through" : ""}`}
          />
        </form>
        <form action={moveSubtask.bind(null, subtask.id)} onSubmit={guardOffline}>
          <input type="hidden" name="direction" value="up" />
          <button
            type="submit"
            disabled={first}
            aria-label={`上移：${subtask.title}`}
            data-tooltip="上移"
            className={iconButton}
          >
            <Icon name="arrow-up" size="sm" />
          </button>
        </form>
        <form action={moveSubtask.bind(null, subtask.id)} onSubmit={guardOffline}>
          <input type="hidden" name="direction" value="down" />
          <button
            type="submit"
            disabled={last}
            aria-label={`下移：${subtask.title}`}
            data-tooltip="下移"
            className={iconButton}
          >
            <Icon name="arrow-down" size="sm" />
          </button>
        </form>
        <form action={deleteSubtask.bind(null, subtask.id)} onSubmit={guardOffline}>
          <button
            type="submit"
            aria-label={`删除子任务：${subtask.title}`}
            data-tooltip="删除子任务"
            className={iconButton}
          >
            <Icon name="x" size="sm" />
          </button>
        </form>
      </div>
      {error && (
        <p id={`${inputId}-error`} role="alert" className="pl-12 text-sm text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

function AddSubtaskForm({ taskId }: { taskId: string }) {
  const [state, formAction, pending] = useActionState<SubtaskState, FormData>(addSubtask, {});
  const guardOffline = useOfflineGuard();
  const error = state.fieldErrors?.title?.[0] ?? state.formError;
  const inputId = useId();
  return (
    <form action={formAction} onSubmit={guardOffline} className="flex flex-col gap-1.5">
      <input type="hidden" name="taskId" value={taskId} />
      <div className="flex gap-2">
        <label htmlFor={inputId} className="sr-only">
          子任务标题
        </label>
        <input
          id={inputId}
          name="title"
          required
          maxLength={TASK_TITLE_MAX}
          placeholder="添加子任务"
          defaultValue={state.ok ? "" : (state.values?.title ?? "")}
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-border-strong bg-surface px-3 text-base outline-none focus:border-foreground"
        />
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 shrink-0 rounded-full border border-border px-4 text-body hover:bg-hover active:bg-selected"
        >
          添加子任务
        </button>
      </div>
      {error && (
        <p id={`${inputId}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

/** 单层子任务（FR-029）：勾选、改名、上移 / 下移（不用拖拽，FR-034）、删除、添加；全部为原生表单 */
export function SubtaskList({ task }: { task: TaskDetail }) {
  const { subtasks, progress } = task;
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="flex items-baseline gap-2 text-sm font-medium">
        子任务
        {progress && (
          <span className="font-normal text-muted">
            {progress.done}/{progress.total} · {progress.percent}%
          </span>
        )}
      </h2>
      {subtasks.length > 0 && (
        <ul className="flex flex-col">
          {subtasks.map((subtask, i) => (
            <SubtaskRow
              key={subtask.id}
              subtask={subtask}
              first={i === 0}
              last={i === subtasks.length - 1}
            />
          ))}
        </ul>
      )}
      {/* 全部完成但父任务未完成：提示可以完成，但不自动完成（FR-031） */}
      {progress?.percent === 100 && !task.completedAt && (
        <p role="status" className="text-sm text-muted">
          所有子任务已完成，可以完成此任务。
        </p>
      )}
      <AddSubtaskForm taskId={task.id} />
    </section>
  );
}
