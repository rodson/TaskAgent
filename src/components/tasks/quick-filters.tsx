import Link from "next/link";

import { Icon, type IconName } from "@/components/ui/icon";
import { DUE_FILTER_LABELS, listHref } from "@/features/tasks/list-url";
import type { DueRange, ListQuery } from "@/features/tasks/validation";

const rowClass = "flex max-w-full items-center gap-1.5 overflow-x-auto px-1";
const quickFilterClass =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-border px-4 text-body hover:bg-hover active:bg-selected";
const activeClass = "border-border-strong bg-selected font-medium";

const OPTIONS: { label: string; due: DueRange | undefined; icon: IconName }[] = [
  { label: "全部", due: undefined, icon: "list-todo" },
  { label: DUE_FILTER_LABELS.today, due: "today", icon: "calendar" },
  { label: DUE_FILTER_LABELS.week, due: "week", icon: "calendar-range" },
];

/** 按截止时间快捷筛选：普通链接生成，URL 保留其余筛选条件，无 JS 也可用 */
export function QuickFilters({ query }: { query: ListQuery }) {
  return (
    <div role="group" aria-label="按截止时间快捷筛选" className={rowClass}>
      {OPTIONS.map(({ label, due, icon }) => {
        const current = query.due === due;
        return (
          <Link
            key={label}
            href={listHref({ ...query, due })}
            scroll={false}
            aria-current={current ? "true" : undefined}
            className={`${quickFilterClass} ${current ? activeClass : ""}`}
          >
            <Icon name={icon} size="sm" />
            {label}
          </Link>
        );
      })}
    </div>
  );
}

/** 与快捷筛选同高的占位，避免 Suspense 完成后布局跳动 */
export function QuickFiltersSkeleton() {
  return (
    <div aria-hidden className={rowClass}>
      {OPTIONS.map(({ label }) => (
        <span key={label} className="h-11 w-20 shrink-0 rounded-full bg-selected" />
      ))}
    </div>
  );
}
