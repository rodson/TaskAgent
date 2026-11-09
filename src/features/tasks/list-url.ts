import type { DISPLAY_STATUSES, DueRange, ListQuery, Priority } from "./validation";

// 纯函数：把列表查询条件转回 URL（筛选面板、排序菜单、清除链接共用），前后端共用

export function listSearchParams(query: Partial<ListQuery>): URLSearchParams {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  for (const tag of query.tag ?? []) params.append("tag", tag);
  if (query.project) params.set("project", query.project);
  for (const p of query.priority ?? []) params.append("priority", p);
  for (const s of query.status ?? []) params.append("status", s);
  if (query.sort && query.sort !== "due") params.set("sort", query.sort);
  if (query.due) params.set("due", query.due);
  return params;
}

export function listHref(query: Partial<ListQuery>): string {
  const params = listSearchParams(query).toString();
  return params ? `/?${params}` : "/";
}

/** 激活的筛选条件数（不含项目视图本身与排序），用于“筛选（n）” */
export function activeFilterCount(query: ListQuery): number {
  return query.tag.length + query.priority.length + query.status.length + (query.due ? 1 : 0);
}

export function hasFiltersOrSearch(query: ListQuery): boolean {
  return activeFilterCount(query) > 0 || !!query.q;
}

export const PRIORITY_FILTER_LABELS: Record<Priority, string> = {
  high: "高",
  medium: "中",
  low: "低",
};

export const STATUS_FILTER_LABELS: Record<(typeof DISPLAY_STATUSES)[number], string> = {
  todo: "待办",
  in_progress: "进行中",
  overdue: "已延期",
  done: "已完成",
};

export const DUE_FILTER_LABELS: Record<DueRange, string> = {
  today: "今天",
  week: "本周",
};

const DUE_ACTIVE_FILTER_LABELS: Record<DueRange, string> = {
  today: "今天到期",
  week: "本周到期",
};

export type ActiveFilterItem = { key: string; label: string; href: string };

/**
 * 已生效的筛选条件（标签、优先级、状态），每项附带“只去掉这一项”的列表地址，
 * 供列表顶部逐项移除（002 FR-011）。名称已不存在的标签（如刚被删除）不列出。
 */
export function activeFilterItems(
  query: ListQuery,
  tagNames: Map<string, string>,
): ActiveFilterItem[] {
  const without = <K extends "tag" | "priority" | "status">(key: K, value: string) =>
    listHref({ ...query, [key]: query[key].filter((v) => v !== value) });

  return [
    ...(query.due
      ? [
          {
            key: "due",
            label: DUE_ACTIVE_FILTER_LABELS[query.due],
            href: listHref({ ...query, due: undefined }),
          },
        ]
      : []),
    ...query.tag.flatMap((id) => {
      const name = tagNames.get(id);
      return name ? [{ key: `tag-${id}`, label: name, href: without("tag", id) }] : [];
    }),
    ...query.priority.map((p) => ({
      key: `priority-${p}`,
      label: PRIORITY_FILTER_LABELS[p],
      href: without("priority", p),
    })),
    ...query.status.map((s) => ({
      key: `status-${s}`,
      label: STATUS_FILTER_LABELS[s],
      href: without("status", s),
    })),
  ];
}

/** 清除全部筛选条件，保留搜索、项目视图与排序 */
export function clearFiltersHref(query: Pick<ListQuery, "q" | "project" | "sort">): string {
  return listHref({ q: query.q, project: query.project, sort: query.sort });
}
