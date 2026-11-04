import { randomUUID } from "node:crypto";

import { connection } from "next/server";

import { listProjects } from "@/features/projects/queries";
import { listTags } from "@/features/tags/queries";
import { Composer } from "./composer";

/** /plan 视图下新建任务时的计划归属；不传时按 FR-004 从截止时间派生 */
export type PlanInput = { scope: "day" | "week"; date: string; monday: string };

/**
 * 在请求时生成首个请求 id（无 JS 时也能提交）。需在 <Suspense> 内渲染：
 * connection() 之前生成随机值会被预渲染固定下来。
 */
export async function ComposerSlot({ plan }: { plan?: PlanInput }) {
  await connection();
  const [tags, { active }] = await Promise.all([listTags(), listProjects()]);
  return (
    <Composer
      initialRequestId={randomUUID()}
      tags={tags.map(({ id, name }) => ({ id, name }))}
      projects={active}
      plan={plan}
    />
  );
}
