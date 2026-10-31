"use client";

import { useActionState, useEffect, useRef } from "react";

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
import { TASK_NOTES_MAX, TASK_TITLE_MAX } from "@/features/tasks/validation";
import type { FormState } from "@/lib/form";

const initialState: UpdateTaskState = {};
const initialButtonState: FormState = {};

const fieldClass =
  "w-full rounded-xl border border-border bg-surface px-4 text-base outline-none focus:border-foreground/40";
const buttonClass =
  "min-h-11 rounded-full border border-border px-4 text-sm hover:bg-surface-hover active:bg-surface-hover";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-danger">
      {message}
    </p>
  );
}

/** 编辑标题与备注；输入框非受控，草稿暂存保证请求途中断网后可恢复修改（FR-035） */
function EditForm({ task }: { task: TaskDetail }) {
  const [state, formAction, pending] = useActionState(updateTask, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const { restored, saveDraft, clearDraft } = useFormDraft(`task:${task.id}`, formRef);
  const guardOffline = useOfflineGuard();

  useEffect(() => {
    if (state.ok) clearDraft();
  }, [state, clearDraft]);

  const titleError = state.fieldErrors?.title?.[0];
  const notesError = state.fieldErrors?.notes?.[0];
  const status = restored ? "已恢复未保存的修改" : state.ok ? "已保存" : "";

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
        <label htmlFor="task-title" className="text-sm font-medium">
          标题
        </label>
        <input
          id="task-title"
          name="title"
          required
          maxLength={TASK_TITLE_MAX}
          defaultValue={state.values?.title ?? task.title}
          autoComplete="off"
          aria-invalid={!!titleError}
          aria-describedby={titleError ? "task-title-error" : undefined}
          className={`${fieldClass} min-h-11`}
        />
        <FieldError id="task-title-error" message={titleError} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="task-notes" className="text-sm font-medium">
          备注
        </label>
        <textarea
          id="task-notes"
          name="notes"
          rows={5}
          maxLength={TASK_NOTES_MAX}
          defaultValue={state.values?.notes ?? task.notes}
          aria-invalid={!!notesError}
          aria-describedby={notesError ? "task-notes-error" : undefined}
          className={`${fieldClass} py-3`}
        />
        <FieldError id="task-notes-error" message={notesError} />
      </div>
      <FieldError id="task-form-error" message={state.formError} />
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground active:opacity-80 disabled:opacity-40"
        >
          保存
        </button>
        <p role="status" className="text-sm text-muted">
          {status}
        </p>
      </div>
    </form>
  );
}

function CompleteForm({ task }: { task: TaskDetail }) {
  const [state, formAction, pending] = useActionState(completeTask, initialButtonState);
  const guardOffline = useOfflineGuard();
  return (
    <form action={formAction} onSubmit={guardOffline}>
      <input type="hidden" name="id" value={task.id} />
      <button type="submit" disabled={pending} className={buttonClass}>
        标记为已完成
      </button>
      <FieldError id="complete-error" message={state.formError} />
    </form>
  );
}

function DeleteForm({ task }: { task: TaskDetail }) {
  const [state, formAction, pending] = useActionState(deleteTask, initialButtonState);
  const guardOffline = useOfflineGuard();
  const hydrated = useHydrated();
  return (
    <form action={formAction} onSubmit={guardOffline}>
      <input type="hidden" name="id" value={task.id} />
      {/* 删除后回到列表，并显示带“撤销”的横幅 */}
      <input type="hidden" name="from" value="detail" />
      {!hydrated && <input type="hidden" name="nojs" value="1" />}
      <button type="submit" disabled={pending} className={`${buttonClass} text-danger`}>
        删除
      </button>
      <FieldError id="delete-error" message={state.formError} />
    </form>
  );
}

export function TaskDetailForm({ task }: { task: TaskDetail }) {
  const guardOffline = useOfflineGuard();
  return (
    <div className="flex flex-col gap-6">
      <EditForm task={task} />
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
