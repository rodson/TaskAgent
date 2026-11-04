import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { planHref, shiftPlanDate } from "@/features/planning/plan-url";
import type { PlanContext } from "./types";

const iconButton =
  "flex size-11 shrink-0 items-center justify-center rounded-full border border-border hover:bg-hover active:bg-selected";
const textLink =
  "flex min-h-11 shrink-0 items-center rounded-full border border-border px-3 text-body hover:bg-hover active:bg-selected";
const fieldClass =
  "min-h-11 w-full min-w-0 rounded-[10px] border border-border-strong bg-surface px-3 text-base outline-none focus:border-foreground";

/** 日期导航与跳转：全部是 <Link> / method=get 表单，无 JS 可用（FR-007、FR-013） */
export function PlanNav({ ctx }: { ctx: PlanContext }) {
  const dayHref = (delta: number) =>
    planHref({
      scope: ctx.scope,
      mode: ctx.mode,
      date: shiftPlanDate(ctx.date, "day", delta),
    });
  const weekHref = (delta: number) =>
    planHref({
      scope: ctx.scope,
      mode: ctx.mode,
      date: shiftPlanDate(ctx.date, "week", delta),
    });

  return (
    <div className="flex flex-col gap-2 px-1">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={dayHref(-1)} aria-label="上一天" className={iconButton}>
          <Icon name="chevron-left" />
        </Link>
        <Link href={dayHref(1)} aria-label="下一天" className={iconButton}>
          <Icon name="chevron-right" />
        </Link>
        <Link href={weekHref(-1)} aria-label="上一周" className={textLink}>
          上一周
        </Link>
        <Link href={weekHref(1)} aria-label="下一周" className={textLink}>
          下一周
        </Link>
        <Link
          href={planHref({ scope: "day", mode: ctx.mode })}
          aria-label="回到今天"
          className={textLink}
        >
          回到今天
        </Link>
        <Link
          href={planHref({ scope: "week", mode: ctx.mode })}
          aria-label="回到本周"
          className={textLink}
        >
          回到本周
        </Link>
      </div>
      <form method="get" action="/plan" className="flex min-w-0 flex-1 items-center gap-2">
        <input type="hidden" name="scope" value={ctx.scope} />
        <input type="hidden" name="mode" value={ctx.mode} />
        <label htmlFor="plan-jump-date" className="sr-only">
          跳转到日期
        </label>
        <input
          id="plan-jump-date"
          type="date"
          name="date"
          defaultValue={ctx.date}
          className={fieldClass}
        />
        <button
          type="submit"
          className="min-h-11 shrink-0 rounded-full border border-border px-4 text-body hover:bg-hover active:bg-selected"
        >
          跳转
        </button>
      </form>
    </div>
  );
}
