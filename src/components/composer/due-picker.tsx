"use client";

import type { Ref } from "react";

import { DueFields, type Due, type DueFieldsHandle } from "@/components/schedule/due-fields";
import { Picker } from "./picker";

/** Composer 工具条的“设置截止时间”弹出层 */
export function DuePicker({
  idPrefix,
  defaultText,
  active,
  onChange,
  ref,
}: {
  idPrefix: string;
  defaultText?: string;
  active: boolean;
  onChange: (due: Due | null) => void;
  ref?: Ref<DueFieldsHandle>;
}) {
  return (
    <Picker
      id={`${idPrefix}-due-picker`}
      label="设置截止时间"
      tooltip="截止时间"
      icon="calendar"
      active={active}
    >
      <div className="px-1 pb-1">
        <DueFields
          ref={ref}
          idPrefix={idPrefix}
          initialDue={null}
          defaultText={defaultText}
          onChange={onChange}
        />
      </div>
    </Picker>
  );
}
