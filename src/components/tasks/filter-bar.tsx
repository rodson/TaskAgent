"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef } from "react";

import { legendClass, optionClass, popoverClass } from "@/components/composer/picker";
import { Icon } from "@/components/ui/icon";
import { anchorStyles, useClosePopoverOnHide } from "@/components/ui/popover";
import {
  activeFilterCount,
  clearFiltersHref,
  listHref,
  PRIORITY_FILTER_LABELS,
  STATUS_FILTER_LABELS,
} from "@/features/tasks/list-url";
import {
  DISPLAY_STATUSES,
  PRIORITIES,
  type ListQuery,
  type Sort,
} from "@/features/tasks/validation";

const PRIORITY_OPTIONS = PRIORITIES.map((value) => [value, PRIORITY_FILTER_LABELS[value]] as const);
const STATUS_OPTIONS = DISPLAY_STATUSES.map(
  (value) => [value, STATUS_FILTER_LABELS[value]] as const,
);

export const SORT_LABELS: Record<Sort, string> = {
  due: "截止时间",
  priority: "优先级",
  created: "创建时间",
};

/** 列表工具栏中的胶囊按钮；生效/展开时用选中底色（002 FR-009、FR-011） */
const toolButton =
  "flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-border px-3 text-body hover:bg-hover active:bg-selected aria-expanded:bg-selected";
const panelClass = `${popoverClass} popover-end [--popover-width:20rem]`;

function Group({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className="border-b border-border py-1 last:border-0">
      <legend className={legendClass}>{legend}</legend>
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
  const filterAnchor = anchorStyles(filterId);
  const sortAnchor = anchorStyles(sortId);
  useClosePopoverOnHide(filterId);
  useClosePopoverOnHide(sortId);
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
      {/*
        窄屏只显示图标与数字。可访问名称为“筛选”或“筛选（N）”，放在一个读屏专用片段里，
        不用 aria-label，避免与可见文字不一致（axe label-content-name-mismatch）
      */}
      <button
        type="button"
        popoverTarget={filterId}
        style={filterAnchor.trigger}
        data-tooltip="筛选"
        className={`${toolButton} ${count > 0 ? "border-transparent bg-selected font-medium" : ""}`}
      >
        <Icon name="list-filter" size="sm" />
        <span className="sr-only">{count > 0 ? `筛选（${count}）` : "筛选"}</span>
        <span aria-hidden className="max-sm:hidden">
          筛选
        </span>
        {count > 0 && (
          <span aria-hidden className="tabular-nums">
            {count}
          </span>
        )}
      </button>
      <div
        id={filterId}
        popover="auto"
        aria-label="筛选"
        style={filterAnchor.popover}
        className={panelClass}
      >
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
          {query.due && <input type="hidden" name="due" value={query.due} />}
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
              className="min-h-11 flex-1 rounded-full bg-primary text-body font-medium text-primary-foreground active:opacity-80"
            >
              应用
            </button>
            <Link
              href={clearFiltersHref(query)}
              onClick={() => document.getElementById(filterId)?.hidePopover()}
              className="flex min-h-11 flex-1 items-center justify-center rounded-full border border-border text-body hover:bg-hover active:bg-selected"
            >
              清除筛选
            </Link>
          </div>
        </form>
      </div>

      <button
        type="button"
        popoverTarget={sortId}
        style={sortAnchor.trigger}
        aria-label={`排序：${SORT_LABELS[query.sort]}`}
        data-tooltip="排序"
        className={toolButton}
      >
        <Icon name="arrow-up-down" size="sm" />
        <span className="max-sm:hidden">{SORT_LABELS[query.sort]}</span>
      </button>
      <div
        id={sortId}
        popover="auto"
        aria-label="排序"
        style={sortAnchor.popover}
        className={`${popoverClass} popover-end [--popover-width:14rem]`}
      >
        <p className={legendClass}>排序方式</p>
        {(Object.keys(SORT_LABELS) as Sort[]).map((sort) => (
          <Link
            key={sort}
            href={listHref({ ...query, sort })}
            aria-current={sort === query.sort ? "true" : undefined}
            onClick={() => document.getElementById(sortId)?.hidePopover()}
            className="flex min-h-11 items-center justify-between rounded-[10px] px-3 text-body hover:bg-hover active:bg-selected aria-[current]:font-medium"
          >
            {SORT_LABELS[sort]}
            {sort === query.sort && <Icon name="check" size="sm" />}
          </Link>
        ))}
      </div>
    </>
  );
}
