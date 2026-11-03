"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { useHydrated } from "@/components/shell/use-hydrated";
import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import { ConfirmPanel } from "@/components/tasks/confirm-panel";
import type { FormState } from "@/lib/form";

// 标签与项目管理共用的列表：新建、重命名、删除（删除前按需二次确认，FR-012）

type NameState = FormState<{ name: string }>;
type NameAction = (prev: NameState, formData: FormData) => Promise<NameState>;
type DeleteAction = (prev: FormState, formData: FormData) => Promise<FormState>;

export type NameListProps = {
  /** 用于可访问名称与提示文案，如“标签”“项目” */
  noun: string;
  maxLength: number;
  items: { id: string; name: string; extra?: React.ReactNode }[];
  createAction: NameAction;
  renameAction: NameAction;
  deleteAction: DeleteAction;
  /** 无 JS 时取消确认后回到的地址 */
  cancelHref: string;
};

const inputClass =
  "min-h-11 min-w-0 flex-1 rounded-[10px] border border-border-strong bg-surface px-3 text-base outline-none focus:border-foreground";
const buttonClass =
  "min-h-11 shrink-0 rounded-full border border-border px-4 text-body hover:bg-hover active:bg-selected disabled:opacity-40";

function ErrorText({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-meta text-danger">
      {message}
    </p>
  );
}

function CreateForm({ noun, maxLength, createAction }: NameListProps) {
  const [state, formAction, pending] = useActionState(createAction, {});
  const guardOffline = useOfflineGuard();
  const error = state.fieldErrors?.name?.[0] ?? state.formError;
  const inputId = `new-${noun}`;
  return (
    <form action={formAction} onSubmit={guardOffline} className="flex flex-col gap-1.5">
      <div className="flex gap-2">
        <label htmlFor={inputId} className="sr-only">
          新{noun}名称
        </label>
        <input
          id={inputId}
          name="name"
          required
          maxLength={maxLength}
          placeholder={`新${noun}名称`}
          defaultValue={state.ok ? "" : (state.values?.name ?? "")}
          aria-invalid={!!error}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className={inputClass}
        />
        <button type="submit" disabled={pending} className={buttonClass}>
          新建{noun}
        </button>
      </div>
      <ErrorText id={`${inputId}-error`} message={error} />
    </form>
  );
}

function ItemRow({
  item,
  noun,
  maxLength,
  renameAction,
  deleteAction,
  cancelHref,
}: { item: NameListProps["items"][number] } & NameListProps) {
  const [renameState, renameFormAction, renaming] = useActionState(renameAction, {});
  const [deleteState, deleteFormAction, deleting] = useActionState(deleteAction, {});
  const [dismissed, setDismissed] = useState<FormState | null>(null);
  const hydrated = useHydrated();
  const guardOffline = useOfflineGuard();
  const confirm = deleteState.needsConfirm;
  const confirming = !!confirm && dismissed !== deleteState;
  const renameError = renameState.fieldErrors?.name?.[0] ?? renameState.formError;
  const inputId = `${noun}-${item.id}`;
  const savedRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (renameState.ok) savedRef.current?.focus();
  }, [renameState]);

  return (
    <li className="flex flex-col gap-2 rounded-[14px] border border-border p-3">
      <form action={renameFormAction} onSubmit={guardOffline} className="flex flex-wrap gap-2">
        <input type="hidden" name="id" value={item.id} />
        <label htmlFor={inputId} className="sr-only">
          {noun}名称：{item.name}
        </label>
        <input
          id={inputId}
          name="name"
          required
          maxLength={maxLength}
          defaultValue={renameState.values?.name ?? item.name}
          aria-invalid={!!renameError}
          aria-describedby={renameError ? `${inputId}-error` : undefined}
          className={inputClass}
        />
        <button
          type="submit"
          disabled={renaming}
          aria-label={`保存名称：${item.name}`}
          className={buttonClass}
        >
          保存
        </button>
      </form>
      <ErrorText id={`${inputId}-error`} message={renameError} />
      <p ref={savedRef} tabIndex={-1} role="status" className="text-meta text-muted empty:hidden">
        {renameState.ok ? "已保存" : ""}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {item.extra}
        <form action={deleteFormAction} onSubmit={guardOffline}>
          <input type="hidden" name="id" value={item.id} />
          <button
            type="submit"
            disabled={deleting}
            aria-label={`删除${noun}：${item.name}`}
            className={`${buttonClass} text-danger`}
          >
            删除
          </button>
        </form>
      </div>
      <ErrorText id={`${inputId}-delete-error`} message={deleteState.formError} />
      {confirming && (
        <ConfirmPanel
          title={`${confirm.count} 个任务使用此${noun}，确认删除？`}
          description={`删除后这些任务仍会保留，只是不再属于「${item.name}」。`}
          cancelHref={cancelHref}
          onCancel={hydrated ? () => setDismissed(deleteState) : undefined}
        >
          <form action={deleteFormAction} onSubmit={guardOffline}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="confirm" value="1" />
            <button
              type="submit"
              disabled={deleting}
              className="min-h-11 rounded-full bg-danger px-4 text-body font-medium text-danger-foreground active:opacity-80"
            >
              确认删除
            </button>
          </form>
        </ConfirmPanel>
      )}
    </li>
  );
}

export function NameList(props: NameListProps) {
  return (
    <div className="flex flex-col gap-3">
      <CreateForm {...props} />
      {props.items.length === 0 ? (
        <p className="py-4 text-center text-meta text-muted">还没有{props.noun}。</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {props.items.map((item) => (
            <ItemRow key={item.id} item={item} {...props} />
          ))}
        </ul>
      )}
    </div>
  );
}
