"use client";

import { Picker, legendClass, optionClass } from "./picker";

export const PRIORITY_LABELS = { high: "高", medium: "中", low: "低" } as const;

/** 优先级单选：高 / 中 / 低（默认低，FR-013） */
export function PriorityPicker({
  id,
  defaultValue,
  active,
}: {
  id: string;
  defaultValue: string;
  /** 当前是否选了非默认值（由外层表单的实时选择决定） */
  active: boolean;
}) {
  return (
    <Picker id={id} label="设置优先级" tooltip="优先级" icon="flag" active={active}>
      <fieldset>
        <legend className={legendClass}>优先级</legend>
        {(["high", "medium", "low"] as const).map((value) => (
          <label key={value} className={optionClass}>
            <input
              type="radio"
              name="priority"
              value={value}
              defaultChecked={defaultValue === value}
              className="size-4"
            />
            {PRIORITY_LABELS[value]}
          </label>
        ))}
      </fieldset>
    </Picker>
  );
}
