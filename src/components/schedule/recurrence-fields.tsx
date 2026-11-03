"use client";

import { useImperativeHandle, useRef, useState, type Ref } from "react";

import { useHydrated } from "@/components/shell/use-hydrated";
import { describeRule, encodeWeekdays, type Frequency } from "@/features/tasks/recurrence";

export type RecurrenceValue = {
  frequency: Frequency | "";
  weekdays: number[];
  monthDay: number | null;
};

export type RecurrenceFieldsHandle = { clear: () => void };

const FREQUENCY_OPTIONS = [
  ["", "不重复"],
  ["daily", "每天"],
  ["weekly", "每周"],
  ["monthly", "每月"],
] as const;

// 周一到周日；值为 getDay()（0 = 周日）
const WEEKDAY_OPTIONS = [
  [1, "周一"],
  [2, "周二"],
  [3, "周三"],
  [4, "周四"],
  [5, "周五"],
  [6, "周六"],
  [0, "周日"],
] as const;

const chipClass =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border-strong px-3 text-body has-[:checked]:border-foreground has-[:checked]:bg-selected has-[:checked]:font-medium";

/** 用于 chip 的规则描述；未选择重复或缺少星期 / 日期时为 null */
export function describeValue(value: RecurrenceValue): string | null {
  if (!value.frequency) return null;
  if (value.frequency === "weekly" && value.weekdays.length === 0) return "每周";
  if (value.frequency === "monthly" && !value.monthDay) return "每月";
  return describeRule({
    frequency: value.frequency,
    weekdays: encodeWeekdays(value.weekdays),
    monthDay: value.monthDay,
  });
}

/**
 * 重复规则（FR-024）：每天 / 每周（可多选星期）/ 每月（按日期）。需要截止时间，enabled 为 false 时
 * 整组禁用（禁用的字段不会提交）。有 JS 时选“每周 / 每月”会按截止日期预选星期 / 日期。
 */
export function RecurrenceFields({
  idPrefix,
  enabled,
  defaultValue,
  due,
  error,
  onChange,
  ref,
}: {
  idPrefix: string;
  enabled: boolean;
  defaultValue: RecurrenceValue;
  /** 当前截止时间，用于预选星期 / 日期 */
  due: Date | null;
  error?: string;
  onChange?: (value: RecurrenceValue) => void;
  ref?: Ref<RecurrenceFieldsHandle>;
}) {
  const hydrated = useHydrated();
  const fieldsetRef = useRef<HTMLFieldSetElement>(null);
  const [value, setValue] = useState<RecurrenceValue>(defaultValue);

  function read(): RecurrenceValue {
    const fieldset = fieldsetRef.current;
    if (!fieldset) return value;
    const checked = (selector: string) =>
      Array.from(fieldset.querySelectorAll<HTMLInputElement>(selector)).filter((i) => i.checked);
    const frequency = (checked('input[name="recurrence"]')[0]?.value ??
      "") as RecurrenceValue["frequency"];
    const monthDay = fieldset.querySelector<HTMLSelectElement>('select[name="monthDay"]')?.value;
    return {
      frequency,
      weekdays: checked('input[name="weekdays"]').map((i) => Number(i.value)),
      monthDay: monthDay ? Number(monthDay) : null,
    };
  }

  function sync() {
    const next = read();
    setValue(next);
    onChange?.(next);
  }

  function selectFrequency(frequency: RecurrenceValue["frequency"]) {
    const fieldset = fieldsetRef.current;
    if (!fieldset) return;
    const radio = fieldset.querySelector<HTMLInputElement>(
      `input[name="recurrence"][value="${frequency}"]`,
    );
    if (radio) radio.checked = true;
    // 按截止日期预选：每周 → 截止日的星期；每月 → 截止日的日号
    if (due && frequency === "weekly" && read().weekdays.length === 0) {
      const box = fieldset.querySelector<HTMLInputElement>(
        `input[name="weekdays"][value="${due.getDay()}"]`,
      );
      if (box) box.checked = true;
    }
    if (due && frequency === "monthly") {
      const select = fieldset.querySelector<HTMLSelectElement>('select[name="monthDay"]');
      if (select && !value.monthDay) select.value = String(due.getDate());
    }
    sync();
  }

  useImperativeHandle(ref, () => ({ clear: () => selectFrequency("") }));

  const showWeekdays = !hydrated || value.frequency === "weekly";
  const showMonthDay = !hydrated || value.frequency === "monthly";
  const errorId = `${idPrefix}-recurrence-error`;

  return (
    <fieldset
      ref={fieldsetRef}
      disabled={!enabled}
      onChange={sync}
      aria-describedby={error ? errorId : undefined}
      className="flex flex-col gap-2 disabled:opacity-50"
    >
      <legend className="pb-1 text-meta font-medium">重复</legend>
      {!enabled && <p className="text-meta text-muted">需先设置截止时间</p>}
      <div className="flex flex-wrap gap-1.5">
        {FREQUENCY_OPTIONS.map(([option, label]) => (
          <label key={option} className={chipClass}>
            <input
              type="radio"
              name="recurrence"
              value={option}
              defaultChecked={defaultValue.frequency === option}
              onChange={() => selectFrequency(option)}
              className="size-4"
            />
            {label}
          </label>
        ))}
      </div>
      {showWeekdays && (
        <fieldset className="flex flex-col gap-1">
          <legend className="pb-1 text-label text-muted">每周的哪几天</legend>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAY_OPTIONS.map(([day, label]) => (
              <label key={day} className={chipClass}>
                <input
                  type="checkbox"
                  name="weekdays"
                  value={day}
                  defaultChecked={defaultValue.weekdays.includes(day)}
                  className="size-4"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {showMonthDay && (
        <label className="flex items-center gap-2 text-body">
          每月
          <select
            name="monthDay"
            aria-label="每月日期"
            defaultValue={defaultValue.monthDay ?? ""}
            className="min-h-11 rounded-[10px] border border-border-strong bg-background px-3 text-base outline-none focus:border-foreground"
          >
            <option value="">选择日期</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
              <option key={day} value={day}>
                {day} 日
              </option>
            ))}
          </select>
          （没有该日期的月份取最后一天）
        </label>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
