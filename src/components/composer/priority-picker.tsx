"use client";

import { Picker, optionClass } from "./picker";

export const PRIORITY_LABELS = { high: "高", medium: "中", low: "低" } as const;

/** 优先级单选：高 / 中 / 低（默认低，FR-013） */
export function PriorityPicker({ id, defaultValue }: { id: string; defaultValue: string }) {
  return (
    <Picker id={id} label="设置优先级" icon="⚑" active={defaultValue !== "low"}>
      <fieldset>
        <legend className="px-3 py-2 text-xs text-muted">优先级</legend>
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
