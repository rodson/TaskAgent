"use client";

import type { Ref } from "react";

import {
  ReminderFields,
  type ReminderFieldsHandle,
  type RemindValue,
} from "@/components/schedule/reminder-fields";
import { Picker } from "./picker";

/** Composer 工具条的“设置提醒”弹出层；未设截止时间或只设了日期时禁用（FR-021） */
export function ReminderPicker({
  idPrefix,
  enabled,
  active,
  defaultValue,
  onChange,
  ref,
}: {
  idPrefix: string;
  enabled: boolean;
  active: boolean;
  defaultValue: RemindValue;
  onChange: (value: RemindValue) => void;
  ref?: Ref<ReminderFieldsHandle>;
}) {
  return (
    <Picker
      id={`${idPrefix}-remind-picker`}
      label="设置提醒"
      tooltip="提醒"
      icon="bell"
      active={active}
      disabled={!enabled}
      disabledReason="需先设置具体时刻"
    >
      <div className="px-1 pb-1">
        <ReminderFields
          ref={ref}
          idPrefix={idPrefix}
          enabled={enabled}
          defaultValue={defaultValue}
          onChange={onChange}
        />
      </div>
    </Picker>
  );
}
