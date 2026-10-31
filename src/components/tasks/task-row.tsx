"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";

import { useToast } from "@/components/shell/toast-region";
import { useHydrated } from "@/components/shell/use-hydrated";
import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import { completeTask, deleteTask, restoreTask, uncompleteTask } from "@/features/tasks/actions";
import type { TaskListItem } from "@/features/tasks/queries";
import type { FormState } from "@/lib/form";

const initialState: FormState = {};

const checkClass = "flex size-11 shrink-0 items-center justify-center rounded-full";

function CompleteButton({ task }: { task: TaskListItem }) {
  const [, formAction, pending] = useActionState(completeTask, initialState);
  const guardOffline = useOfflineGuard();
  return (
    <form action={formAction} onSubmit={guardOffline}>
      <input type="hidden" name="id" value={task.id} />
      <button
        type="submit"
        aria-label={`标记为已完成：${task.title}`}
        aria-pressed={false}
        disabled={pending}
        className={checkClass}
      >
        <span className="size-5 rounded-full border-2 border-muted" />
      </button>
    </form>
  );
}

function UncompleteButton({ task }: { task: TaskListItem }) {
  const guardOffline = useOfflineGuard();
  return (
    <form action={uncompleteTask.bind(null, task.id)} onSubmit={guardOffline}>
      <button
        type="submit"
        aria-label={`标记为未完成：${task.title}`}
        aria-pressed
        className={checkClass}
      >
        <span className="flex size-5 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
          ✓
        </span>
      </button>
    </form>
  );
}

function DeleteMenuItem({ task, menuId }: { task: TaskListItem; menuId: string }) {
  const [, formAction] = useActionState(deleteTask, initialState);
  const hydrated = useHydrated();
  const showToast = useToast();
  const guardOffline = useOfflineGuard();

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!guardOffline(event)) return;
        document.getElementById(menuId)?.hidePopover();
        // 行会随删除立即消失，因此在提交时显示 toast，而不是等 action 返回
        showToast({
          message: `已删除「${task.title}」`,
          action: { label: "撤销", onClick: () => startTransition(() => restoreTask(task.id)) },
          durationMs: 5000,
        });
      }}
    >
      <input type="hidden" name="id" value={task.id} />
      {/* 水合前（无 JS）无法显示 toast，由服务端重定向到带“撤销”的横幅（research R8） */}
      {!hydrated && <input type="hidden" name="nojs" value="1" />}
      <button
        type="submit"
        className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm text-danger hover:bg-surface-hover active:bg-surface-hover"
      >
        删除
      </button>
    </form>
  );
}

/** 行尾“⋯”菜单：原生 popover，无 JS 也能打开 */
function TaskMenu({ task }: { task: TaskListItem }) {
  const menuId = `menu-${task.id}`;
  return (
    <>
      <button
        type="button"
        popoverTarget={menuId}
        aria-label={`更多操作：${task.title}`}
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-hover active:bg-surface-hover"
      >
        ⋯
      </button>
      <div
        id={menuId}
        popover="auto"
        className="menu-popover m-auto w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface p-1 text-foreground shadow-lg"
      >
        <p className="truncate px-3 py-2 text-xs text-muted">{task.title}</p>
        <DeleteMenuItem task={task} menuId={menuId} />
      </div>
    </>
  );
}

export function TaskRow({ task }: { task: TaskListItem }) {
  const done = task.completedAt !== null;
  return (
    <li className="flex items-start gap-1 rounded-xl px-1 hover:bg-surface-hover">
      {done ? <UncompleteButton task={task} /> : <CompleteButton task={task} />}
      <div className="min-w-0 flex-1">
        <Link
          href={`/tasks/${task.id}`}
          className={`flex min-h-11 items-center py-2 [overflow-wrap:anywhere] break-words ${done ? "text-muted line-through" : ""}`}
        >
          {task.title}
        </Link>
      </div>
      <TaskMenu task={task} />
    </li>
  );
}
