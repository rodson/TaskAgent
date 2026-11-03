"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef } from "react";

import { Icon } from "@/components/ui/icon";
import { listHref } from "@/features/tasks/list-url";
import { SEARCH_MAX, type ListQuery } from "@/features/tasks/validation";

/**
 * 关键词搜索（FR-037）：method="get" 的表单，无 JS 时回车提交；有 JS 时 300ms 防抖后
 * router.replace 更新 ?q=，输入法组字期间不触发。保留其他筛选参数。
 */
export function SearchBox({ query, autoFocus }: { query: ListQuery; autoFocus?: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const composing = useRef(false);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  useEffect(() => () => clearTimeout(timer.current), []);

  // 地址中的关键词被其他入口改变（如“清除筛选/搜索”）时同步输入框；正在输入时不打断
  useEffect(() => {
    const input = inputRef.current;
    if (input && document.activeElement !== input) input.value = query.q ?? "";
  }, [query.q]);

  function schedule(value: string) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      router.replace(listHref({ ...query, q: value.trim() || undefined }), { scroll: false });
    }, 300);
  }

  return (
    <form method="get" action="/" role="search" className="relative">
      {query.tag.map((tag) => (
        <input key={tag} type="hidden" name="tag" value={tag} />
      ))}
      {query.project && <input type="hidden" name="project" value={query.project} />}
      {query.priority.map((p) => (
        <input key={p} type="hidden" name="priority" value={p} />
      ))}
      {query.status.map((s) => (
        <input key={s} type="hidden" name="status" value={s} />
      ))}
      {query.sort !== "due" && <input type="hidden" name="sort" value={query.sort} />}
      <Icon
        name="search"
        size="sm"
        className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted"
      />
      <input
        ref={inputRef}
        id={inputId}
        data-focus="search"
        type="search"
        name="q"
        aria-label="搜索任务"
        placeholder="搜索任务"
        maxLength={SEARCH_MAX}
        defaultValue={query.q ?? ""}
        autoComplete="off"
        enterKeyHint="search"
        onCompositionStart={() => (composing.current = true)}
        onCompositionEnd={(event) => {
          composing.current = false;
          schedule(event.currentTarget.value);
        }}
        onChange={(event) => {
          if (!composing.current) schedule(event.currentTarget.value);
        }}
        className="min-h-11 w-full rounded-full border border-transparent bg-selected pr-4 pl-10 text-base outline-none placeholder:text-muted focus:border-border-strong focus:bg-surface"
      />
    </form>
  );
}
