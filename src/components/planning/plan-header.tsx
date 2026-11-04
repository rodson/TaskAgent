import Link from "next/link";

import { TopBar } from "@/components/shell/top-bar";
import { Icon, type IconName } from "@/components/ui/icon";
import { weekBounds } from "@/features/planning/calendar";
import { dayTitle, rangeLabel } from "@/features/planning/format";
import { planHref } from "@/features/planning/plan-url";
import { PlanNav } from "./plan-nav";
import type { PlanContext } from "./types";

const tabClass =
  "flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-body hover:bg-hover active:bg-selected";
const activeClass = "border-border-strong bg-selected font-medium";

function Tab({
  href,
  label,
  icon,
  current,
}: {
  href: string;
  label: string;
  icon: IconName;
  current: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`${tabClass} ${current ? activeClass : ""}`}
    >
      <Icon name={icon} size="sm" />
      {label}
    </Link>
  );
}

/** 视图标题 + 计划/回顾切换 + 按天/按周切换 + 日期导航（contracts/ui-plan.md） */
export function PlanHeader({ ctx }: { ctx: PlanContext }) {
  const sunday = weekBounds(ctx.monday, ctx.timeZone).days[6];
  const title = ctx.scope === "week" ? rangeLabel(ctx.monday, sunday) : dayTitle(ctx.date);
  const href = (scope: PlanContext["scope"], mode: PlanContext["mode"]) =>
    planHref({ scope, mode, date: ctx.date });

  return (
    <>
      <TopBar title={title} />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-2 pt-1">
        <div className="flex flex-wrap items-center gap-2 px-1">
          <Tab
            href={href(ctx.scope, "plan")}
            label="计划"
            icon="list-todo"
            current={ctx.mode === "plan"}
          />
          <Tab
            href={href(ctx.scope, "review")}
            label="回顾"
            icon="check"
            current={ctx.mode === "review"}
          />
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          <Tab
            href={href("day", ctx.mode)}
            label="按天查看"
            icon="calendar"
            current={ctx.scope === "day"}
          />
          <Tab
            href={href("week", ctx.mode)}
            label="按周查看"
            icon="calendar-range"
            current={ctx.scope === "week"}
          />
        </div>
        <PlanNav ctx={ctx} />
      </div>
    </>
  );
}
