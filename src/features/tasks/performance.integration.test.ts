import { beforeAll, describe, expect, it, vi } from "vitest";

import { subtasks, tags, taskTags, tasks } from "@/db/schema";
import { resetTestDb, testDb } from "@/test/db";
import { listTasks } from "./queries";
import { listQuerySchema } from "./validation";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);
vi.mock("next/headers", async () => (await import("@/test/next-mocks")).nextHeadersMock);

const db = testDb.db;

// SC-003：1000 条任务下，切换筛选或输入搜索关键词后 1 秒内得到结果（服务端部分）
describe("listTasks with 1000 tasks", () => {
  beforeAll(async () => {
    await resetTestDb();
    const tagIds = (await db.select({ id: tags.id }).from(tags)).map((t) => t.id);
    const priorities = ["high", "medium", "low"] as const;
    const rows = Array.from({ length: 1000 }, (_, i) => ({
      id: crypto.randomUUID(),
      title: `任务 ${i}${i % 50 === 0 ? " 报销" : ""}`,
      notes: i % 7 === 0 ? "需要报销发票" : "",
      priority: priorities[i % 3],
      dueAt: i % 2 ? new Date(Date.now() + (i - 500) * 3600_000) : null,
      completedAt: i % 5 === 0 ? new Date() : null,
    }));
    for (let i = 0; i < rows.length; i += 200)
      await db.insert(tasks).values(rows.slice(i, i + 200));
    await db
      .insert(taskTags)
      .values(rows.map((r, i) => ({ taskId: r.id, tagId: tagIds[i % tagIds.length] })));
    await db
      .insert(subtasks)
      .values(
        rows.slice(0, 300).map((r, i) => ({ taskId: r.id, title: `子任务 ${i}`, position: 0 })),
      );
  });

  it("filters and searches within one second", async () => {
    const [tag] = await db.select({ id: tags.id }).from(tags).limit(1);
    const queries = [
      {},
      { q: "报销" },
      { tag: tag.id, priority: ["high", "medium"] },
      { q: "报销", tag: tag.id, status: ["todo", "overdue"], sort: "priority" },
    ];
    for (const params of queries) {
      const started = performance.now();
      const result = await listTasks(listQuerySchema.parse(params));
      const elapsed = performance.now() - started;
      expect(result.open.length + result.completed.length).toBeGreaterThan(0);
      expect(elapsed).toBeLessThan(1000);
    }
  });
});
