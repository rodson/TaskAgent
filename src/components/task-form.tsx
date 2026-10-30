"use client";

import { useActionState } from "react";

import { createTask, type CreateTaskState } from "@/features/tasks/actions";
import { TASK_TITLE_MAX } from "@/features/tasks/validation";

const initialState: CreateTaskState = {};

export function TaskForm() {
  const [state, formAction, pending] = useActionState(createTask, initialState);

  const error = state.errors?.title?.[0];

  // React 19 会在 action 完成后自动重置非受控表单；校验失败时用 defaultValue 回填用户输入
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <label htmlFor="title" className="sr-only">
          任务标题
        </label>
        <input
          id="title"
          name="title"
          required
          maxLength={TASK_TITLE_MAX}
          defaultValue={state.title}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="添加新任务…"
          aria-invalid={!!error}
          aria-describedby={error ? "title-error" : undefined}
          // text-base (16px) 防止 iOS Safari 聚焦时自动缩放
          className="min-h-11 flex-1 rounded-xl border border-border bg-surface px-4 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
        />
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 shrink-0 rounded-xl bg-primary px-5 font-medium text-primary-foreground active:opacity-80 disabled:opacity-50"
        >
          {pending ? "添加中" : "添加"}
        </button>
      </div>
      {error && (
        <p id="title-error" role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
