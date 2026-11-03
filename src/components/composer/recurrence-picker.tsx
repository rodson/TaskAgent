"use client";

import type { Ref } from "react";

import {
  RecurrenceFields,
  type RecurrenceFieldsHandle,
  type RecurrenceValue,
} from "@/components/schedule/recurrence-fields";
import { Picker } from "./picker";

const NONE: RecurrenceValue = { frequency: "", weekdays: [], monthDay: null };

/** Composer 工具条的“设置重复”弹出层；未设截止时间时禁用（FR-024） */
export function RecurrencePicker({
  idPrefix,
  due,
  active,
  onChange,
  ref,
}: {
  idPrefix: string;
  due: Date | null;
  active: boolean;
  onChange: (value: RecurrenceValue) => void;
  ref?: Ref<RecurrenceFieldsHandle>;
}) {
  return (
    <Picker
      id={`${idPrefix}-recurrence-picker`}
      label="设置重复"
      tooltip="重复"
      icon="repeat"
      active={active}
      disabled={!due}
      disabledReason="需先设置截止时间"
    >
      <div className="px-1 pb-1">
        <RecurrenceFields
          ref={ref}
          idPrefix={idPrefix}
          enabled={!!due}
          defaultValue={NONE}
          due={due}
          onChange={onChange}
        />
      </div>
    </Picker>
  );
}
