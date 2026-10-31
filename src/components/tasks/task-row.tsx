"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";

import { useToast } from "@/components/shell/toast-region";
import { useHydrated } from "@/components/shell/use-hydrated";
import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import {
  completeTask,
  deleteTask,
  restoreTask,
  setWorkflowStatus,
  uncompleteTask,
} from "@/features/tasks/actions";
import type { TaskListItem } from "@/features/tasks/queries";
import type { FormState } from "@/lib/form";
import { ConfirmPanel } from "./confirm-panel";

const initialState: FormState = {};

const checkClass = "flex size-11 shrink-0 items-center justify-center rounded-full";
const menuItemClass =
  "flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm hover:bg-surface-hover active:bg-surface-hover";
const confirmButton =
  "min-h-11 rounded-full border border-border px-4 text-sm hover:bg-surface-hover active:bg-surface-hover";

type FormAction = (formData: FormData) => void;

/** 每个提交都带上任务 id；水合前额外带 nojs=1（删除后由服务端重定向到撤销横幅，research R8） */
function TaskFields({ task, nojs }: { task: TaskListItem; nojs?: boolean }) {
  const hydrated = useHydrated();
  return (
    <>
      <input type="hidden" name="id" value={task.id} />
      {nojs && !hydrated && <input type="hidden" name="nojs" value="1" />}
    </>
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

/** 待办 ⇄ 进行中（FR-015）；只对未完成任务显示 */
function WorkflowMenuItem({ task }: { task: TaskListItem }) {
  const guardOffline = useOfflineGuard();
  const toInProgress = task.workflowStatus === "todo";
  return (
    <form action={setWorkflowStatus.bind(null, task.id)} onSubmit={guardOffline}>
      <input type="hidden" name="status" value={toInProgress ? "in_progress" : "todo"} />
      <button type="submit" className={menuItemClass}>
        {toInProgress ? "设为进行中" : "设为待办"}
      </button>
    </form>
  );
}

const badge = "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs";

/**
 * 次要信息行：只显示非默认值（FR-017）——优先级“高/中”（图标 + 文字）、
 * 状态“进行中/已延期”（文字），以及截止时间、进度、重复、项目、标签。
 */
function TaskMeta({ task }: { task: TaskListItem }) {
  const items: React.ReactNode[] = [];
  if (task.priority === "high") {
    items.push(
      <span key="priority" className={`${badge} font-medium`}>
        <span aria-hidden>⚑</span>高
      </span>,
    );
  } else if (task.priority === "medium") {
    items.push(
      <span key="priority" className={badge}>
        <span aria-hidden>⚐</span>中
      </span>,
    );
  }
  if (task.displayStatus === "overdue") {
    items.push(
      <span key="status" className={`${badge} font-medium text-danger`}>
        <span aria-hidden>◷</span>已延期
      </span>,
    );
  } else if (task.displayStatus === "in_progress") {
    items.push(
      <span key="status" className={`${badge} bg-surface-hover`}>
        进行中
      </span>,
    );
  }
  if (task.dueLabel) {
    items.push(
      <span key="due" className={task.displayStatus === "overdue" ? "text-danger" : undefined}>
        {task.dueLabel}
      </span>,
    );
  }
  if (task.progress) {
    items.push(
      <span key="progress">
        {task.progress.done}/{task.progress.total} · {task.progress.percent}%
      </span>,
    );
  }
  if (task.isRecurring) {
    items.push(
      <span key="recurring" role="img" aria-label="重复任务">
        🔁
      </span>,
    );
  }
  if (task.projectName) items.push(<span key="project">📁 {task.projectName}</span>);
  for (const tag of task.tags) items.push(<span key={`tag-${tag.id}`}># {tag.name}</span>);

  if (items.length === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pb-2 text-xs text-muted">{items}</p>
  );
}

/** 行尾“⋯”菜单：原生 popover，无 JS 也能打开 */
function TaskMenu({
  task,
  menuId,
  deleteAction,
  onDelete,
}: {
  task: TaskListItem;
  menuId: string;
  deleteAction: FormAction;
  onDelete: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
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
        {task.completedAt === null && <WorkflowMenuItem task={task} />}
        <form action={deleteAction} onSubmit={onDelete}>
          <TaskFields task={task} nojs />
          <button type="submit" className={`${menuItemClass} text-danger`}>
            删除
          </button>
        </form>
      </div>
    </>
  );
}

/**
 * 一行任务。完成与删除的 useActionState 放在行这一级：需要二次确认时（还有未完成子任务、
 * 删除重复任务），确认区内联显示在行下方——无 JS 时整页刷新后弹出层会关闭，放在菜单里就看不到了。
 */
export function TaskRow({ task }: { task: TaskListItem }) {
  const [completeState, completeAction, completing] = useActionState(completeTask, initialState);
  const [deleteState, deleteAction] = useActionState(deleteTask, initialState);
  const [dismissed, setDismissed] = useState<FormState[]>([]);
  const hydrated = useHydrated();
  const showToast = useToast();
  const guardOffline = useOfflineGuard();
  const done = task.completedAt !== null;
  const menuId = `menu-${task.id}`;
  // 未完成的重复任务删除前要先选择范围，不能直接显示“已删除”
  const asksDeleteScope = task.isRecurring && !done;

  const pending = (state: FormState) => !!state.needsConfirm && !dismissed.includes(state);
  const confirmComplete = pending(completeState) ? completeState.needsConfirm : undefined;
  const confirmDelete = pending(deleteState) ? deleteState.needsConfirm : undefined;
  const cancel = hydrated
    ? (state: FormState) => () => setDismissed((list) => [...list, state])
    : () => undefined;

  /** 行会随删除立即消失，因此在提交时显示带“撤销”的 toast，而不是等 action 返回 */
  function toastDeleted() {
    showToast({
      message: `已删除「${task.title}」`,
      action: { label: "撤销", onClick: () => startTransition(() => restoreTask(task.id)) },
      durationMs: 5000,
    });
  }

  return (
    <li className="flex flex-col rounded-xl px-1 hover:bg-surface-hover">
      <div className="flex items-start gap-1">
        {done ? (
          <UncompleteButton task={task} />
        ) : (
          <form action={completeAction} onSubmit={guardOffline}>
            <TaskFields task={task} />
            <button
              type="submit"
              aria-label={`标记为已完成：${task.title}`}
              aria-pressed={false}
              disabled={completing}
              className={checkClass}
            >
              <span className="size-5 rounded-full border-2 border-muted" />
            </button>
          </form>
        )}
        <div className="min-w-0 flex-1">
          <Link
            href={`/tasks/${task.id}`}
            className={`flex min-h-11 items-center py-2 [overflow-wrap:anywhere] break-words ${done ? "text-muted line-through" : ""}`}
          >
            {task.title}
          </Link>
          {!done && <TaskMeta task={task} />}
        </div>
        <TaskMenu
          task={task}
          menuId={menuId}
          deleteAction={deleteAction}
          onDelete={(event) => {
            if (!guardOffline(event)) return;
            document.getElementById(menuId)?.hidePopover();
            if (!asksDeleteScope) toastDeleted();
          }}
        />
      </div>
      {(completeState.formError ?? deleteState.formError) && (
        <p role="alert" className="px-12 pb-2 text-sm text-danger">
          {completeState.formError ?? deleteState.formError}
        </p>
      )}
      {confirmComplete?.kind === "complete-with-open-subtasks" && (
        <div className="pb-2 pl-12">
          <ConfirmPanel
            title={`还有 ${confirmComplete.count} 个子任务未完成`}
            description="确认后父任务与所有子任务一并标记为已完成。"
            cancelHref="/"
            onCancel={cancel(completeState)}
          >
            <form action={completeAction} onSubmit={guardOffline}>
              <TaskFields task={task} />
              <input type="hidden" name="confirm" value="1" />
              <button type="submit" className={confirmButton}>
                全部完成
              </button>
            </form>
          </ConfirmPanel>
        </div>
      )}
      {confirmDelete?.kind === "recurring-scope" && (
        <div className="pb-2 pl-12">
          <ConfirmPanel
            title={`删除重复任务「${task.title}」`}
            description="“仅删除本次”会照常生成下一次；“停止重复”之后不再生成。"
            cancelHref="/"
            onCancel={cancel(deleteState)}
          >
            <form
              action={deleteAction}
              onSubmit={(event) => {
                if (guardOffline(event)) toastDeleted();
              }}
              className="flex flex-wrap gap-2"
            >
              <TaskFields task={task} nojs />
              <button type="submit" name="scope" value="this" className={confirmButton}>
                仅删除本次
              </button>
              <button
                type="submit"
                name="scope"
                value="stop"
                className={`${confirmButton} text-danger`}
              >
                停止重复
              </button>
            </form>
          </ConfirmPanel>
        </div>
      )}
    </li>
  );
}
