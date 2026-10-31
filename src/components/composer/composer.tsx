"use client";

import { useActionState, useEffect, useRef } from "react";

import { useFormDraft } from "@/components/shell/use-form-draft";
import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import { createTask, type CreateTaskState } from "@/features/tasks/actions";
import { TASK_TITLE_MAX } from "@/features/tasks/validation";

const initialState: CreateTaskState = {};

export const COMPOSER_INPUT_ID = "composer-title";

/**
 * 底部圆角输入框（类 ChatGPT），用于快速新建任务（contracts/ui-shell.md）。
 * 输入框为非受控组件：水合前已输入的内容不会被清空；React 19 在 action 完成后会把表单
 * 重置为 defaultValue，因此失败时用 defaultValue 回填用户输入。
 */
export function Composer({ initialRequestId }: { initialRequestId: string }) {
  const [state, formAction, pending] = useActionState(createTask, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { restored, saveDraft, clearDraft } = useFormDraft("composer", formRef);
  const guardOffline = useOfflineGuard();

  const error = state.fieldErrors?.title?.[0] ?? state.formError;

  useEffect(() => {
    if (state.ok) clearDraft();
  }, [state, clearDraft]);

  // 侧栏“新建任务”链接到 /#composer：从其他页面跳转过来时聚焦输入框
  useEffect(() => {
    if (window.location.hash === "#composer") inputRef.current?.focus();
  }, []);

  return (
    <div className="sticky bottom-0 z-10 bg-gradient-to-t from-background from-70% to-transparent px-3 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <form
        ref={formRef}
        id="composer"
        aria-label="新建任务"
        action={formAction}
        onSubmit={(event) => {
          if (guardOffline(event)) saveDraft();
        }}
        className="mx-auto flex w-full max-w-3xl items-end gap-2 rounded-[28px] border border-border bg-surface py-1.5 pr-1.5 pl-5 shadow-[0_2px_12px_rgb(0_0_0/0.08)]"
      >
        {/* 请求 id 即新任务 id，由服务端生成，重复提交不会重复创建（FR-033） */}
        <input type="hidden" name="requestId" defaultValue={state.requestId ?? initialRequestId} />
        <label htmlFor={COMPOSER_INPUT_ID} className="sr-only">
          任务标题
        </label>
        <textarea
          ref={inputRef}
          id={COMPOSER_INPUT_ID}
          name="title"
          rows={1}
          required
          maxLength={TASK_TITLE_MAX}
          defaultValue={state.values?.title ?? ""}
          placeholder="添加任务…"
          autoComplete="off"
          enterKeyHint="send"
          aria-invalid={!!error}
          aria-describedby={error ? "composer-title-error" : undefined}
          onKeyDown={(event) => {
            // Enter 提交、Shift+Enter 换行；输入法组字时的 Enter 只用于选词
            if (event.key !== "Enter" || event.shiftKey) return;
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          // text-base (16px) 防止 iOS Safari 聚焦时自动缩放
          className="[field-sizing:content] max-h-40 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base outline-none placeholder:text-muted"
        />
        <button
          type="submit"
          aria-label="添加任务"
          disabled={pending}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground active:opacity-80 disabled:opacity-40"
        >
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <path d="M12 19V5M5 12l7-7 7 7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </form>
      <div className="mx-auto max-w-3xl px-5">
        {error && (
          <p id="composer-title-error" role="alert" className="pt-1.5 text-sm text-danger">
            {error}
          </p>
        )}
        <p role="status" className="text-sm text-muted empty:hidden">
          {restored ? "已恢复未保存的修改" : ""}
        </p>
      </div>
    </div>
  );
}

/** Composer 读取请求 id 前的占位，尺寸与 Composer 一致，避免布局跳动 */
export function ComposerSkeleton() {
  return (
    <div className="sticky bottom-0 px-3 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto h-14 w-full max-w-3xl rounded-[28px] border border-border bg-surface" />
    </div>
  );
}
