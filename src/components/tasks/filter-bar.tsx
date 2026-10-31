"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef } from "react";

import { optionClass } from "@/components/composer/picker";
import { activeFilterCount, listHref } from "@/features/tasks/list-url";
import type { ListQuery, Sort } from "@/features/tasks/validation";

const PRIORITY_OPTIONS = [
  ["high", "高"],
  ["medium", "中"],
  ["low", "低"],
] as const;

const STATUS_OPTIONS = [
  ["todo", "待办"],
  ["in_progress", "进行中"],
  ["overdue", "已延期"],
  ["done", "已完成"],
] as const;

export const SORT_LABELS: Record<Sort, string> = {
  due: "截止时间",
  priority: "优先级",
  created: "创建时间",
};

const toolButton =
  "flex min-h-11 min-w-11 shrink-0 justify-center items-center gap-1 rounded-full px-3 text-sm text-muted hover:bg-surface-hover active:bg-surface-hover aria-expanded:text-foreground";
const panelClass =
  "menu-popover m-auto max-h-[80dvh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-border bg-surface p-2 text-foreground shadow-lg";

function Group({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className="border-b border-border py-1 last:border-0">
      <legend className="px-3 pt-2 pb-1 text-xs text-muted">{legend}</legend>
      {children}
    </fieldset>
  );
}

/**
 * 筛选与排序（FR-016）。筛选面板是 method="get" 的表单：无 JS 时点“应用”生效，
 * 有 JS 时每次改动立即用 router.replace 更新地址。排序菜单是普通链接。
 */
export function FilterBar({
  query,
  tags,
}: {
  query: ListQuery;
  tags: { id: string; name: string }[];
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  // 列表页会因查询参数不同而保留多个实例，弹出层 id 需唯一
  const uid = useId();
  const filterId = `${uid}-filter`;
  const sortId = `${uid}-sort`;
  const count = activeFilterCount(query);
  const queryKey = listHref(query);

  // 复选框是非受控的（无 JS 也能用）；地址被其他入口改变（如“清除筛选”）时，同步勾选状态
  useEffect(() => {
    const selected: Record<string, string[]> = {
      tag: query.tag,
      priority: query.priority,
      status: query.status,
    };
    for (const box of formRef.current?.querySelectorAll<HTMLInputElement>("input[type=checkbox]") ??
      []) {
      box.checked = selected[box.name]?.includes(box.value) ?? false;
    }
    // queryKey 已涵盖 query 中用到的全部字段
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  return (
    <>
      <button type="button" popoverTarget={filterId} className={toolButton}>
        <span aria-hidden>⚲</span>
        {count > 0 ? `筛选（${count}）` : "筛选"}
      </button>
      <div id={filterId} popover="auto" aria-label="筛选" className={panelClass}>
        <form
          ref={formRef}
          method="get"
          action="/"
          onChange={(event) => {
            const params = new URLSearchParams();
            for (const [key, value] of new FormData(event.currentTarget)) {
              if (typeof value === "string" && value) params.append(key, value);
            }
            const qs = params.toString();
            router.replace(qs ? `/?${qs}` : "/", { scroll: false });
          }}
        >
          {query.q && <input type="hidden" name="q" value={query.q} />}
          {query.project && <input type="hidden" name="project" value={query.project} />}
          {query.sort !== "due" && <input type="hidden" name="sort" value={query.sort} />}
          {tags.length > 0 && (
            <Group legend="标签">
              {tags.map((tag) => (
                <label key={tag.id} className={optionClass}>
                  <input
                    type="checkbox"
                    name="tag"
                    value={tag.id}
                    defaultChecked={query.tag.includes(tag.id)}
                    className="size-4"
                  />
                  <span className="truncate">{tag.name}</span>
                </label>
              ))}
            </Group>
          )}
          <Group legend="优先级">
            {PRIORITY_OPTIONS.map(([value, label]) => (
              <label key={value} className={optionClass}>
                <input
                  type="checkbox"
                  name="priority"
                  value={value}
                  defaultChecked={query.priority.includes(value)}
                  className="size-4"
                />
                {label}
              </label>
            ))}
          </Group>
          <Group legend="状态">
            {STATUS_OPTIONS.map(([value, label]) => (
              <label key={value} className={optionClass}>
                <input
                  type="checkbox"
                  name="status"
                  value={value}
                  defaultChecked={query.status.includes(value)}
                  className="size-4"
                />
                {label}
              </label>
            ))}
          </Group>
          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              className="min-h-11 flex-1 rounded-full bg-primary text-sm font-medium text-primary-foreground"
            >
              应用
            </button>
            <Link
              href={listHref({ q: query.q, project: query.project, sort: query.sort })}
              onClick={() => document.getElementById(filterId)?.hidePopover()}
              className="flex min-h-11 flex-1 items-center justify-center rounded-full border border-border text-sm"
            >
              清除筛选
            </Link>
          </div>
        </form>
      </div>

      <button
        type="button"
        popoverTarget={sortId}
        aria-label={`排序：${SORT_LABELS[query.sort]}`}
        className={toolButton}
      >
        <span aria-hidden>⇅</span>
        <span className="hidden sm:inline">{SORT_LABELS[query.sort]}</span>
      </button>
      <div id={sortId} popover="auto" aria-label="排序" className={`${panelClass} w-56`}>
        <p className="px-3 py-2 text-xs text-muted">排序方式</p>
        {(Object.keys(SORT_LABELS) as Sort[]).map((sort) => (
          <Link
            key={sort}
            href={listHref({ ...query, sort })}
            aria-current={sort === query.sort ? "true" : undefined}
            onClick={() => document.getElementById(sortId)?.hidePopover()}
            className="flex min-h-11 items-center justify-between rounded-lg px-3 text-sm hover:bg-surface-hover aria-[current]:font-medium"
          >
            {SORT_LABELS[sort]}
            {sort === query.sort && <span aria-hidden>✓</span>}
          </Link>
        ))}
      </div>
    </>
  );
}
