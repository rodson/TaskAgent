import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { activeFilterItems, clearFiltersHref } from "@/features/tasks/list-url";
import type { ListQuery } from "@/features/tasks/validation";

/**
 * 列表顶部的“已生效条件”（002 FR-011）：每项是去掉该条件后的列表链接，最后是“清除全部”。
 * 纯链接，无 JS 可用。
 */
export function ActiveFilters({
  query,
  tags,
}: {
  query: ListQuery;
  tags: { id: string; name: string }[];
}) {
  const items = activeFilterItems(query, new Map(tags.map((t) => [t.id, t.name])));
  if (items.length === 0) return null;

  return (
    <ul aria-label="已生效的筛选条件" className="flex flex-wrap items-center gap-1.5 px-1">
      {items.map((item) => (
        <li key={item.key}>
          <Link
            href={item.href}
            scroll={false}
            aria-label={`移除筛选：${item.label}`}
            className="inline-flex min-h-11 items-center gap-1 rounded-full bg-selected pr-2.5 pl-3.5 text-meta hover:bg-hover active:bg-selected"
          >
            {item.label}
            <Icon name="x" size="sm" className="text-muted" />
          </Link>
        </li>
      ))}
      <li>
        <Link
          href={clearFiltersHref(query)}
          scroll={false}
          className="inline-flex min-h-11 items-center px-2 text-meta text-muted underline-offset-4 hover:text-foreground hover:underline"
        >
          清除全部
        </Link>
      </li>
    </ul>
  );
}
