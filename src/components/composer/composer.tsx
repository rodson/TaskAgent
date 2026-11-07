"use client";

import { useActionState, useCallback, useEffect, useId, useRef, useState } from "react";

import { useFormDraft } from "@/components/shell/use-form-draft";
import { useOfflineGuard } from "@/components/shell/use-offline-guard";
import { createTask, type CreateTaskState } from "@/features/tasks/actions";
import { TASK_TITLE_MAX } from "@/features/tasks/validation";
import type { Due, DueFieldsHandle } from "@/components/schedule/due-fields";
import {
  remindLabelOf,
  type ReminderFieldsHandle,
  type RemindValue,
} from "@/components/schedule/reminder-fields";
import { browserTimeZone, formatDue } from "@/features/tasks/time";
import { Icon } from "@/components/ui/icon";
import { Chip } from "./chip";
import {
  describeValue,
  type RecurrenceFieldsHandle,
  type RecurrenceValue,
} from "@/components/schedule/recurrence-fields";
import type { PlanInput } from "./composer-slot";
import { DuePicker } from "./due-picker";
import { RecurrencePicker } from "./recurrence-picker";
import { ReminderPicker } from "./reminder-picker";
import { PRIORITY_LABELS, PriorityPicker } from "./priority-picker";
import { ProjectPicker } from "./project-picker";
import { TagPicker } from "./tag-picker";

const initialState: CreateTaskState = {};

type Option = { id: string; name: string };

/** 工具条中已选的值（从表单字段读取，用于显示 chip） */
type Selection = { priority: string; tagIds: string[]; projectId: string };

function readSelection(form: HTMLFormElement): Selection {
  const data = new FormData(form);
  return {
    priority: String(data.get("priority") ?? "low"),
    tagIds: data.getAll("tagIds").map(String),
    projectId: String(data.get("projectId") ?? ""),
  };
}

function setChecked(form: HTMLFormElement, name: string, value: string, checked: boolean) {
  const input = form.querySelector<HTMLInputElement>(
    `input[name="${name}"][value="${CSS.escape(value)}"]`,
  );
  if (input) input.checked = checked;
}

/**
 * 底部圆角输入框（类 ChatGPT），用于快速新建任务（contracts/ui-shell.md）。
 * 所有字段都是非受控的原生表单控件（工具条的弹出层也在表单内），无 JS 时可直接提交；
 * React 19 在 action 完成后会把表单重置为 defaultValue，因此失败时用 defaultValue 回填输入。
 */
export function Composer({
  initialRequestId,
  tags,
  projects,
  plan,
}: {
  initialRequestId: string;
  tags: Option[];
  /** 未归档的项目（FR-011） */
  projects: Option[];
  /** /plan 视图传入：新任务默认归属当前所看的日或周（FR-008/012） */
  plan?: PlanInput;
}) {
  const [state, formAction, pending] = useActionState(createTask, initialState);
  // Next 会把之前访问过的路由（含不同查询参数的列表页）隐藏后保留在 DOM 中，固定 id 会重复
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { restored, saveDraft, clearDraft } = useFormDraft("composer", formRef);
  const guardOffline = useOfflineGuard();

  const values = state.values ?? {};
  const [selection, setSelection] = useState<Selection>({
    priority: values.priority ?? "low",
    tagIds: values.tagIds ?? [],
    projectId: values.projectId ?? "",
  });
  // 新建的标签要等列表刷新后才有对应复选框，出现后再勾选
  const [pendingTagId, setPendingTagId] = useState<string>();
  // 截止时间与提醒由各自的输入组件管理，这里只保存用于显示 chip 的结果
  const dueRef = useRef<DueFieldsHandle>(null);
  const remindRef = useRef<ReminderFieldsHandle>(null);
  const [due, setDue] = useState<Due | null>(null);
  const [remind, setRemind] = useState<RemindValue>("");
  const repeatRef = useRef<RecurrenceFieldsHandle>(null);
  const [repeat, setRepeat] = useState<string | null>(null);

  function changeDue(next: Due | null) {
    setDue(next);
    // 截止时间被清除或改为只设日期时同时清除提醒（FR-021）
    if (!next?.hasTime) remindRef.current?.clear();
    // 截止时间被清除时同时清除重复规则（FR-024）
    if (!next) repeatRef.current?.clear();
  }

  const refreshSelection = useCallback(() => {
    if (formRef.current) setSelection(readSelection(formRef.current));
  }, []);

  // 所有字段的错误统一显示在输入框下方（弹出层关闭后也能看到），不在各弹出层内重复显示
  const error =
    state.fieldErrors?.title?.[0] ??
    state.fieldErrors?.dueText?.[0] ??
    state.fieldErrors?.dueLocal?.[0] ??
    state.fieldErrors?.remindOffsetMin?.[0] ??
    state.fieldErrors?.recurrence?.[0] ??
    state.fieldErrors?.weekdays?.[0] ??
    state.fieldErrors?.monthDay?.[0] ??
    state.fieldErrors?.tagIds?.[0] ??
    state.formError;

  useEffect(() => {
    if (!state.ok) return;
    clearDraft();
    dueRef.current?.clear();
    remindRef.current?.clear();
    repeatRef.current?.clear();
  }, [state, clearDraft]);

  useEffect(() => {
    if (restored) refreshSelection();
  }, [restored, refreshSelection]);

  useEffect(() => {
    const form = formRef.current;
    if (!form || !pendingTagId || !tags.some((t) => t.id === pendingTagId)) return;
    setChecked(form, "tagIds", pendingTagId, true);
    setPendingTagId(undefined);
    refreshSelection();
  }, [tags, pendingTagId, refreshSelection]);

  // /#composer 链接：从其他页面跳转过来时聚焦输入框（同页聚焦由 onSelect 负责）
  useEffect(() => {
    if (window.location.hash === "#composer") inputRef.current?.focus();
  }, []);

  /** chip 的 ✕：单选字段改回默认值，复选字段取消勾选 */
  function clear(name: string, value: string, fallback?: string) {
    const form = formRef.current;
    if (!form) return;
    if (fallback !== undefined) setChecked(form, name, fallback, true);
    else setChecked(form, name, value, false);
    refreshSelection();
  }

  const tagNames = new Map(tags.map((t) => [t.id, t.name]));
  const projectName = projects.find((p) => p.id === selection.projectId)?.name;
  const chips = [
    due && (
      <Chip
        key="due"
        icon="calendar"
        clearLabel="清除截止时间"
        onClear={() => dueRef.current?.clear()}
      >
        {formatDue(due.at, due.hasTime, new Date(), browserTimeZone())}
      </Chip>
    ),
    repeat && (
      <Chip
        key="repeat"
        icon="repeat"
        clearLabel="清除重复"
        onClear={() => repeatRef.current?.clear()}
      >
        {repeat}
      </Chip>
    ),
    remind && (
      <Chip
        key="remind"
        icon="bell"
        clearLabel="清除提醒"
        onClear={() => remindRef.current?.clear()}
      >
        {remindLabelOf(remind)}
      </Chip>
    ),
    selection.priority !== "low" && (
      <Chip
        key="priority"
        icon="flag"
        filled={selection.priority === "high"}
        clearLabel="清除优先级"
        onClear={() => clear("priority", "", "low")}
      >
        {PRIORITY_LABELS[selection.priority as keyof typeof PRIORITY_LABELS]}
      </Chip>
    ),
    projectName && (
      <Chip
        key="project"
        icon="folder"
        clearLabel="清除项目"
        onClear={() => clear("projectId", "", "")}
      >
        {projectName}
      </Chip>
    ),
    ...selection.tagIds.map(
      (id) =>
        tagNames.has(id) && (
          <Chip
            key={`tag-${id}`}
            icon="hash"
            clearLabel={`清除标签：${tagNames.get(id)}`}
            onClear={() => clear("tagIds", id)}
          >
            {tagNames.get(id)}
          </Chip>
        ),
    ),
  ].filter(Boolean);

  return (
    <div className="sticky bottom-0 z-10 bg-gradient-to-t from-background from-70% to-transparent px-3 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <form
        id="composer"
        ref={formRef}
        aria-label="新建任务"
        action={formAction}
        onSubmit={(event) => {
          if (guardOffline(event)) saveDraft();
        }}
        onChange={refreshSelection}
        // React 在 action 完成后会重置表单；reset 事件先于字段复位触发，下一轮再读取
        onReset={() => setTimeout(refreshSelection)}
        className="mx-auto flex w-full max-w-3xl flex-col rounded-[28px] border border-border bg-surface px-2 pt-2 pb-1.5 shadow-[0_2px_12px_rgb(0_0_0/0.06)] has-[textarea:focus-visible]:border-foreground"
      >
        {/* 请求 id 即新任务 id，由服务端生成，重复提交不会重复创建（FR-033） */}
        <input type="hidden" name="requestId" defaultValue={state.requestId ?? initialRequestId} />
        {/* 计划归属由视图注入，无 JS 时也随表单一起提交；与截止时间字段互不干扰（FR-003） */}
        {plan && (
          <>
            <input
              type="hidden"
              name="planScope"
              defaultValue={plan.scope === "day" ? "day" : "week"}
            />
            {plan.scope === "day" ? (
              <input type="hidden" name="planDay" defaultValue={plan.date} />
            ) : (
              <input type="hidden" name="planWeek" defaultValue={plan.monday} />
            )}
          </>
        )}
        {chips.length > 0 && <div className="flex flex-wrap gap-1 px-1 pb-1">{chips}</div>}
        <label htmlFor={`${uid}-title`} className="sr-only">
          任务标题
        </label>
        <textarea
          ref={inputRef}
          id={`${uid}-title`}
          data-focus="composer"
          name="title"
          rows={1}
          required
          maxLength={TASK_TITLE_MAX}
          defaultValue={values.title ?? ""}
          placeholder={
            plan
              ? plan.scope === "day"
                ? `添加到 ${Number(plan.date.slice(5, 7))}月${Number(plan.date.slice(8, 10))}日…`
                : "添加到本周…"
              : "添加任务…"
          }
          autoComplete="off"
          enterKeyHint="send"
          aria-invalid={!!error}
          aria-describedby={error ? `${uid}-title-error` : undefined}
          onKeyDown={(event) => {
            // Enter 提交、Shift+Enter 换行；输入法组字时的 Enter 只用于选词
            if (event.key !== "Enter" || event.shiftKey) return;
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          // text-base (16px) 防止 iOS Safari 聚焦时自动缩放
          className="[field-sizing:content] max-h-40 min-h-11 w-full resize-none bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-muted"
        />
        <div className="flex items-center gap-1">
          {/* 窄屏放不下全部工具按钮时在这一区域内横向滚动，提交按钮始终固定在右侧 */}
          <div className="flex min-w-0 flex-1 items-center overflow-x-auto">
            <DuePicker
              idPrefix={uid}
              ref={dueRef}
              active={!!due}
              defaultText={values.dueText}
              onChange={changeDue}
            />
            <RecurrencePicker
              idPrefix={uid}
              ref={repeatRef}
              due={due?.at ?? null}
              active={!!repeat}
              onChange={(value: RecurrenceValue) => setRepeat(describeValue(value))}
            />
            <ReminderPicker
              idPrefix={uid}
              ref={remindRef}
              enabled={!!due?.hasTime}
              active={!!remind}
              // 提交失败时 React 会把表单重置为默认值，这里用回填的值保持选择
              defaultValue={(values.remindOffsetMin ?? "") as RemindValue}
              onChange={setRemind}
            />
            <PriorityPicker
              id={`${uid}-priority`}
              defaultValue={values.priority ?? "low"}
              active={selection.priority !== "low"}
            />
            <TagPicker
              id={`${uid}-tags`}
              tags={tags}
              defaultValue={values.tagIds ?? []}
              active={selection.tagIds.length > 0}
              onCreated={setPendingTagId}
            />
            <ProjectPicker
              id={`${uid}-project`}
              projects={projects}
              defaultValue={values.projectId ?? ""}
              active={!!projectName}
            />
          </div>
          <button
            type="submit"
            aria-label="添加任务"
            data-tooltip="添加任务"
            disabled={pending}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground active:opacity-80 disabled:opacity-40"
          >
            <Icon name="arrow-up" />
          </button>
        </div>
      </form>
      <div className="mx-auto max-w-3xl px-5">
        {error && (
          <p id={`${uid}-title-error`} role="alert" className="pt-1.5 text-sm text-danger">
            {error}
          </p>
        )}
        <p role="status" className="text-sm text-muted empty:hidden">
          {restored
            ? "已恢复未保存的修改"
            : state.ok && state.warning
              ? `已添加，${state.warning}`
              : ""}
        </p>
      </div>
    </div>
  );
}

/** Composer 读取数据前的占位，尺寸与 Composer 一致，避免布局跳动 */
export function ComposerSkeleton() {
  return (
    <div className="sticky bottom-0 px-3 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto h-[6.5rem] w-full max-w-3xl rounded-[28px] border border-border bg-surface" />
    </div>
  );
}
