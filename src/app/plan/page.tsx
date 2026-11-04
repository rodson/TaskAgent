import { Suspense } from "react";

import { connection } from "next/server";

import { ComposerSkeleton } from "@/components/composer/composer";
import { ComposerSlot } from "@/components/composer/composer-slot";
import { PlanHeader } from "@/components/planning/plan-header";
import { PlanSkeleton } from "@/components/planning/plan-skeleton";
import { PlanView } from "@/components/planning/plan-view";
import { formatLocalDay, toWeekStart } from "@/features/planning/calendar";
import { planQuerySchema } from "@/features/planning/validation";
import { resolveTimeZone } from "@/features/tasks/timezone";

export const metadata = { title: "计划与回顾" };

type PlanPageProps = Pick<PageProps<"/plan">, "searchParams">;

/**
 * 所有依赖 searchParams / cookies() / Date.now() 的读取都在 <Suspense> 内（cacheComponents）。
 * 参数由独立的 planQuerySchema 解析，与首页 listQuerySchema 完全隔离（FR-024）。
 */
async function PlanContent({ searchParams }: PlanPageProps) {
  await connection();
  const params = await searchParams;
  const query = planQuerySchema.parse(params);
  const timeZone = await resolveTimeZone();
  const today = formatLocalDay(new Date().getTime(), timeZone);
  const date = query.scope === "week" ? toWeekStart(query.date ?? today) : (query.date ?? today);
  const ctx = {
    scope: query.scope,
    mode: query.mode,
    date,
    monday: toWeekStart(date),
    today,
    timeZone,
  } as const;

  return (
    <>
      <PlanHeader ctx={ctx} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-2 px-2 pt-2 pb-[max(11rem,env(safe-area-inset-bottom))]">
        <Suspense
          fallback={
            <div aria-busy="true" className="flex flex-col gap-2">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="h-[52px] rounded-[10px] bg-selected" />
              ))}
            </div>
          }
        >
          <PlanView ctx={ctx} />
        </Suspense>
      </main>
      <Suspense fallback={<ComposerSkeleton />}>
        <ComposerSlot
          plan={
            ctx.mode === "plan"
              ? { scope: ctx.scope, date: ctx.date, monday: ctx.monday }
              : undefined
          }
        />
      </Suspense>
    </>
  );
}

export default function PlanPage({ searchParams }: PlanPageProps) {
  return (
    <Suspense fallback={<PlanSkeleton />}>
      <PlanContent searchParams={searchParams} />
    </Suspense>
  );
}
