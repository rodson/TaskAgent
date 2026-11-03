"use client";

import { useState, useTransition } from "react";

import { useHydrated } from "@/components/shell/use-hydrated";
import { createTag } from "@/features/tags/actions";
import { TAG_NAME_MAX } from "@/features/tags/validation";
import { TASK_TAGS_MAX } from "@/features/tasks/validation";
import { Picker, legendClass, optionClass } from "./picker";

/**
 * 标签多选（FR-010），可就地新建标签（需 JS；无 JS 时引导到管理页）。
 * 新建成功后由 onCreated 通知外层在新复选框出现后勾选它。
 */
export function TagPicker({
  id,
  tags,
  defaultValue,
  active,
  onCreated,
}: {
  id: string;
  tags: { id: string; name: string }[];
  defaultValue: string[];
  active: boolean;
  onCreated?: (tagId: string) => void;
}) {
  const hydrated = useHydrated();
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function create() {
    const formData = new FormData();
    formData.set("name", name);
    startTransition(async () => {
      const state = await createTag({}, formData);
      if (state.tag) {
        setName("");
        setError(undefined);
        onCreated?.(state.tag.id);
      } else {
        setError(state.fieldErrors?.name?.[0] ?? state.formError ?? "创建失败");
      }
    });
  }

  return (
    <Picker id={id} label="选择标签" tooltip="标签" icon="hash" active={active}>
      <fieldset>
        <legend className={legendClass}>标签（最多 {TASK_TAGS_MAX} 个）</legend>
        {tags.map((tag) => (
          <label key={tag.id} className={optionClass}>
            <input
              type="checkbox"
              name="tagIds"
              value={tag.id}
              defaultChecked={defaultValue.includes(tag.id)}
              className="size-4"
            />
            <span className="truncate">{tag.name}</span>
          </label>
        ))}
      </fieldset>
      {hydrated ? (
        <div className="mt-1 flex flex-col gap-1 border-t border-border pt-2">
          <div className="flex gap-1">
            {/* 不带 name：不随任务表单提交 */}
            <input
              aria-label="新标签名称"
              value={name}
              maxLength={TAG_NAME_MAX}
              placeholder="新建标签"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing || e.keyCode === 229) return;
                // 阻止回车提交外层的任务表单
                e.preventDefault();
                if (name.trim()) create();
              }}
              className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-border-strong bg-background px-3 text-base outline-none focus:border-foreground"
            />
            <button
              type="button"
              onClick={create}
              disabled={pending || !name.trim()}
              className="min-h-11 shrink-0 rounded-[10px] px-3 text-body font-medium hover:bg-hover active:bg-selected disabled:opacity-40"
            >
              添加
            </button>
          </div>
          {error && (
            <p role="alert" className="px-1 text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      ) : (
        <a href="/manage#tags" className="block px-3 py-2 text-sm underline">
          管理标签
        </a>
      )}
    </Picker>
  );
}
