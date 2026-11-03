"use client";

import { useImperativeHandle, useRef, useState, type Ref } from "react";

import { useHydrated } from "@/components/shell/use-hydrated";

export const REMIND_OPTIONS = [
  ["", "不提醒"],
  ["0", "准时"],
  ["5", "提前 5 分钟"],
  ["30", "提前 30 分钟"],
  ["60", "提前 1 小时"],
  ["1440", "提前 1 天"],
  ["custom", "自定义时间"],
] as const;

export type RemindValue = (typeof REMIND_OPTIONS)[number][0];

export type ReminderFieldsHandle = { clear: () => void };

/** 已保存的提前量 → 单选值；不在预设中的视为自定义 */
export function remindValueOf(offset: number | null): RemindValue {
  if (offset === null) return "";
  const preset = REMIND_OPTIONS.find(([value]) => value === String(offset));
  return preset ? preset[0] : "custom";
}

export function remindLabelOf(value: RemindValue): string | null {
  if (!value) return null;
  return REMIND_OPTIONS.find(([v]) => v === value)?.[1] ?? null;
}

/**
 * 提醒设置（FR-021）：准时 / 提前 5 分钟 / 30 分钟 / 1 小时 / 1 天，或自定义具体时间。
 * 只有设了具体时刻的截止时间才能设提醒：enabled 为 false 时整组禁用（禁用的字段不会提交）。
 */
export function ReminderFields({
  idPrefix,
  enabled,
  defaultValue,
  defaultLocal,
  error,
  onChange,
  ref,
}: {
  idPrefix: string;
  enabled: boolean;
  defaultValue: RemindValue;
  defaultLocal?: string;
  error?: string;
  onChange?: (value: RemindValue) => void;
  ref?: Ref<ReminderFieldsHandle>;
}) {
  const hydrated = useHydrated();
  const fieldsetRef = useRef<HTMLFieldSetElement>(null);
  const [value, setValue] = useState<RemindValue>(defaultValue);

  function select(next: RemindValue) {
    const input = fieldsetRef.current?.querySelector<HTMLInputElement>(
      `input[name="remindOffsetMin"][value="${next}"]`,
    );
    if (input) input.checked = true;
    setValue(next);
    onChange?.(next);
  }

  // 截止时间被清除或改为只设日期时，由外层调用 clear() 同时清除提醒（FR-021）
  useImperativeHandle(ref, () => ({ clear: () => select("") }));

  const errorId = `${idPrefix}-remind-error`;
  return (
    <fieldset
      ref={fieldsetRef}
      disabled={!enabled}
      aria-describedby={error ? errorId : undefined}
      className="flex flex-col gap-1 disabled:opacity-50"
    >
      <legend className="pb-1 text-meta font-medium">提醒</legend>
      {!enabled && (
        <p className="text-meta text-muted">需先设置具体时刻（只设日期的任务不能提醒）</p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {REMIND_OPTIONS.map(([option, label]) => (
          <label
            key={option}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border-strong px-3 text-body has-[:checked]:border-foreground has-[:checked]:bg-selected has-[:checked]:font-medium"
          >
            <input
              type="radio"
              name="remindOffsetMin"
              value={option}
              defaultChecked={defaultValue === option}
              onChange={() => {
                setValue(option);
                onChange?.(option);
              }}
              className="size-4"
            />
            {label}
          </label>
        ))}
      </div>
      {/* 无 JS 时始终显示自定义时间；有 JS 时只在选了“自定义时间”后显示 */}
      {(!hydrated || value === "custom") && (
        <input
          type="datetime-local"
          name="remindLocal"
          aria-label="自定义提醒时间"
          defaultValue={defaultLocal}
          className="mt-1 min-h-11 rounded-[10px] border border-border-strong bg-background px-3 text-base outline-none focus:border-foreground"
        />
      )}
      {error && (
        <p id={errorId} role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
