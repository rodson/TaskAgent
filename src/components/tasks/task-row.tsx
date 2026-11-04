"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";

import { popoverClass } from "@/components/composer/picker";
import { useToast } from "@/components/shell/toast-region";
import { useHydrated } from "@/components/shell/use-hydrated";
import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import { Icon } from "@/components/ui/icon";
import { anchorStyles, useClosePopoverOnHide } from "@/components/ui/popover";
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
  "flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left text-body hover:bg-hover active:bg-selected";
const confirmButton =
  "min-h-11 rounded-full border border-border px-4 text-body hover:bg-hover active:bg-selected";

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
        <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Icon name="check" size="sm" className="check-draw size-3.5" />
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
        <Icon name="circle-check" size="sm" className="text-muted" />
        {toInProgress ? "设为进行中" : "设为待办"}
      </button>
    </form>
  );
}

const item = "inline-flex items-center gap-1";
const badge = `${item} rounded-md px-1.5 py-px`;

/**
 * 次要信息行：只显示非默认值（FR-017）——优先级“高/中”（图标 + 文字）、
 * 状态“进行中/已延期”（文字），以及截止时间、进度、重复、项目、标签；顺序固定（002 data-model §3）。
 */
function TaskMeta({ task }: { task: TaskListItem }) {
  const items: React.ReactNode[] = [];
  if (task.priority === "high") {
    items.push(
      <span key="priority" className={`${item} font-medium text-foreground`}>
        <Icon name="flag" size="sm" filled />高
      </span>,
    );
  } else if (task.priority === "medium") {
    items.push(
      <span key="priority" className={item}>
        <Icon name="flag" size="sm" />中
      </span>,
    );
  }
  if (task.displayStatus === "overdue") {
    items.push(
      <span key="status" className={`${item} font-medium text-danger`}>
        <Icon name="clock-alert" size="sm" />
        已延期
      </span>,
    );
  } else if (task.displayStatus === "in_progress") {
    items.push(
      <span key="status" className={`${badge} bg-selected text-foreground`}>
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
      <span key="recurring" className={item}>
        <Icon name="repeat" size="sm" label="重复任务" />
      </span>,
    );
  }
  if (task.projectName) {
    items.push(
      <span key="project" className={item}>
        <Icon name="folder" size="sm" />
        {task.projectName}
      </span>,
    );
  }
  for (const tag of task.tags) {
    items.push(
      <span key={`tag-${tag.id}`} className={item}>
        <Icon name="hash" size="sm" />
        {tag.name}
      </span>,
    );
  }

  if (items.length === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pb-2.5 text-meta text-muted">
      {items}
    </p>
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
  useClosePopoverOnHide(menuId);
  const anchor = anchorStyles(menuId);
  return (
    <>
      <button
        type="button"
        popoverTarget={menuId}
        style={anchor.trigger}
        aria-label={`更多操作：${task.title}`}
        data-tooltip="更多操作"
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover active:bg-selected"
      >
        <Icon name="ellipsis" />
      </button>
      <div
        id={menuId}
        popover="auto"
        style={anchor.popover}
        className={`${popoverClass} popover-end [--popover-width:16rem]`}
      >
        <p className="truncate px-3 py-2 text-label text-muted">{task.title}</p>
        {task.completedAt === null && <WorkflowMenuItem task={task} />}
        <form action={deleteAction} onSubmit={onDelete}>
          <TaskFields task={task} nojs />
          <button type="submit" className={`${menuItemClass} text-danger`}>
            <Icon name="trash-2" size="sm" />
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
export function TaskRow({
  task,
  completedAtLabel,
  extra,
}: {
  task: TaskListItem;
  /** 回顾视图显示服务端格式化后的完成时刻（003 T044） */
  completedAtLabel?: string;
  /** 计划视图追加的「调整计划归属」表单，不改变本行的完成/删除逻辑（003 T031） */
  extra?: React.ReactNode;
}) {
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
      icon: "trash-2",
      action: { label: "撤销", onClick: () => startTransition(() => restoreTask(task.id)) },
      durationMs: 5000,
    });
  }

  return (
    <li className="flex flex-col rounded-[10px] px-1 hover:bg-hover">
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
              <span className="size-5 rounded-full border-[1.5px] border-border-strong" />
            </button>
          </form>
        )}
        <div className="min-w-0 flex-1">
          <Link
            href={`/tasks/${task.id}`}
            className={`flex min-h-11 items-center py-2.5 text-body [overflow-wrap:anywhere] break-words ${done ? "text-muted line-through" : ""}`}
          >
            <span className="line-clamp-2">{task.title}</span>
          </Link>
          {done && completedAtLabel && (
            <p className="px-1 pb-1 text-meta text-muted">{completedAtLabel} 完成</p>
          )}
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
      {extra}
    </li>
  );
}
