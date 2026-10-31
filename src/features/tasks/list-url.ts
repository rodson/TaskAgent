import type { ListQuery } from "./validation";

// 纯函数：把列表查询条件转回 URL（筛选面板、排序菜单、清除链接共用），前后端共用

export function listSearchParams(query: Partial<ListQuery>): URLSearchParams {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  for (const tag of query.tag ?? []) params.append("tag", tag);
  if (query.project) params.set("project", query.project);
  for (const p of query.priority ?? []) params.append("priority", p);
  for (const s of query.status ?? []) params.append("status", s);
  if (query.sort && query.sort !== "due") params.set("sort", query.sort);
  return params;
}

export function listHref(query: Partial<ListQuery>): string {
  const params = listSearchParams(query).toString();
  return params ? `/?${params}` : "/";
}

/** 激活的筛选条件数（不含项目视图本身与排序），用于“筛选（n）” */
export function activeFilterCount(query: ListQuery): number {
  return query.tag.length + query.priority.length + query.status.length;
}

export function hasFiltersOrSearch(query: ListQuery): boolean {
  return activeFilterCount(query) > 0 || !!query.q;
}
