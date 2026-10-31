import { randomUUID } from "node:crypto";

import { connection } from "next/server";

import { Composer } from "./composer";

/**
 * 在请求时生成首个请求 id（无 JS 时也能提交）。需在 <Suspense> 内渲染：
 * connection() 之前生成随机值会被预渲染固定下来。
 */
export async function ComposerSlot() {
  await connection();
  return <Composer initialRequestId={randomUUID()} />;
}
