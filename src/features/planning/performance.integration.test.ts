import { beforeAll, describe, expect, it, vi } from "vitest";

import { tasks } from "@/db/schema";
import { resetTestDb, testDb } from "@/test/db";
import { cookieStore } from "@/test/next-mocks";
import { toWeekStart } from "./calendar";
import { getDayPlan, getDayReview, getWeekPlan, getWeekReview } from "./queries";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/cache", async () => (await import("@/test/next-mocks")).nextCacheMock);
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);
vi.mock("next/headers", async () => (await import("@/test/next-mocks")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).nextNavigationMock);

const db = testDb.db;
const SH = "Asia/Shanghai";
const DAY_MS = 24 * 60 * 60 * 1000;
// 固定的 90 天窗口，覆盖 13 个周
const BASE = Date.UTC(2026, 7, 1);
const dayAt = (index: number) => new Date(BASE + index * DAY_MS).toISOString().slice(0, 10);
const SAMPLE_DAY = dayAt(45);
const SAMPLE_MONDAY = toWeekStart(SAMPLE_DAY);

// SC-003：1000 条任务、跨 90 天下，切换日期或周后清单与统计数字 1 秒内呈现（服务端部分）
describe("plan views with 1000 tasks over 90 days", () => {
  beforeAll(async () => {
    await resetTestDb();
    cookieStore.tz = SH;
    const rows = Array.from({ length: 1000 }, (_, index) => {
      const dayIndex = index % 90;
      const planDay = dayAt(dayIndex);
      return {
        id: crypto.randomUUID(),
        title: `任务 ${index}`,
        planDay,
        planWeek: toWeekStart(planDay),
        // 每 3 条里 1 条已完成，完成时刻落在同一天的当地上午
        completedAt:
          index % 3 === 0 ? new Date(BASE + dayIndex * DAY_MS + 9 * 60 * 60 * 1000) : null,
      };
    });
    for (let index = 0; index < rows.length; index += 200) {
      await db.insert(tasks).values(rows.slice(index, index + 200));
    }
  });

  it("day/week plan and review queries each finish within one second", async () => {
    const queries: [string, () => Promise<unknown>][] = [
      ["getDayPlan", () => getDayPlan(SAMPLE_DAY, SH)],
      ["getWeekPlan", () => getWeekPlan(SAMPLE_MONDAY, SH)],
      ["getDayReview", () => getDayReview(SAMPLE_DAY, SH)],
      ["getWeekReview", () => getWeekReview(SAMPLE_MONDAY, SH)],
    ];
    for (const [name, run] of queries) {
      const started = performance.now();
      await run();
      const elapsed = performance.now() - started;
      expect(elapsed, `${name} took ${elapsed.toFixed(0)}ms`).toBeLessThan(1000);
    }
  });
});
