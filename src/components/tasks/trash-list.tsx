"use client";

import { useActionState, useState } from "react";

import { useHydrated } from "@/components/shell/use-hydrated";
import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import { purgeTask, restoreTask } from "@/features/tasks/actions";
import type { TrashItem } from "@/features/tasks/queries";
import type { FormState } from "@/lib/form";
import { ConfirmPanel } from "./confirm-panel";

const initialState: FormState = {};

const buttonClass =
  "min-h-11 rounded-full border border-border px-4 text-sm hover:bg-surface-hover active:bg-surface-hover";

function TrashRow({ item }: { item: TrashItem }) {
  const [state, formAction, pending] = useActionState(purgeTask, initialState);
  const [dismissed, setDismissed] = useState<FormState | null>(null);
  const hydrated = useHydrated();
  const guardOffline = useOfflineGuard();
  const confirming = state.needsConfirm?.kind === "purge-task" && dismissed !== state;

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="[overflow-wrap:anywhere] break-words">{item.title}</p>
          <p className="text-sm text-muted">{item.daysLeft} 天后彻底删除</p>
        </div>
        <form action={restoreTask.bind(null, item.id)} onSubmit={guardOffline}>
          <button type="submit" aria-label={`恢复：${item.title}`} className={buttonClass}>
            恢复
          </button>
        </form>
        <form action={formAction} onSubmit={guardOffline}>
          <input type="hidden" name="id" value={item.id} />
          <button
            type="submit"
            aria-label={`彻底删除：${item.title}`}
            disabled={pending}
            className={`${buttonClass} text-danger`}
          >
            彻底删除
          </button>
        </form>
      </div>
      {state.formError && (
        <p role="alert" className="text-sm text-danger">
          {state.formError}
        </p>
      )}
      {confirming && (
        <ConfirmPanel
          title={`彻底删除「${item.title}」？`}
          description="彻底删除后无法恢复，子任务也会一并删除。"
          cancelHref="/trash"
          onCancel={hydrated ? () => setDismissed(state) : undefined}
        >
          <form action={formAction} onSubmit={guardOffline}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="confirm" value="1" />
            <button
              type="submit"
              disabled={pending}
              className="min-h-11 rounded-full bg-danger px-4 text-sm font-medium text-white active:opacity-80"
            >
              确认彻底删除
            </button>
          </form>
        </ConfirmPanel>
      )}
    </li>
  );
}

export function TrashList({ items }: { items: TrashItem[] }) {
  if (items.length === 0) {
    return <p className="py-16 text-center text-muted">回收站是空的。</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <TrashRow key={item.id} item={item} />
      ))}
    </ul>
  );
}
