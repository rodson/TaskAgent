import { readFileSync } from "node:fs";

import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tasks } from "@/db/schema";
import { resetTestDb, testDb } from "@/test/db";
import { cookieStore } from "@/test/next-mocks";
import { getDayPlan, getDayReview, getWeekPlan, getWeekReview } from "./queries";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/cache", async () => (await import("@/test/next-mocks")).nextCacheMock);
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);
vi.mock("next/headers", async () => (await import("@/test/next-mocks")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).nextNavigationMock);

const db = testDb.db;
const SH = "Asia/Shanghai";

// 2026-11-02 是周一；全部日期按 Asia/Shanghai 的日历日书写
const MONDAY = "2026-11-02";
const WEDNESDAY = "2026-11-04";
const THURSDAY = "2026-11-05";

/** 当地 2026-11-04 09:20 = UTC 01:20 */
function at(localIso: string): Date {
  return new Date(`${localIso}+08:00`);
}

let seq = 0;
async function seed(input: {
  title?: string;
  planDay?: string | null;
  planWeek?: string | null;
  completedAt?: Date | null;
  dueAt?: Date | null;
  deletedAt?: Date | null;
}) {
  const id = crypto.randomUUID();
  await db.insert(tasks).values({
    id,
    title: input.title ?? `任务-${++seq}`,
    planDay: input.planDay ?? null,
    planWeek: input.planWeek ?? null,
    completedAt: input.completedAt ?? null,
    dueAt: input.dueAt ?? null,
    deletedAt: input.deletedAt ?? null,
  });
  return id;
}

beforeEach(async () => {
  await resetTestDb();
  cookieStore.tz = SH;
});

describe("0006 存量回填（FR-005）", () => {
  it("按 APP_TIMEZONE 把 due_at 换算为计划日期与周一，且幂等", async () => {
    const id = await seed({ title: "旧任务", dueAt: at("2026-11-04T23:59:59.999") });
    const noDue = await seed({ title: "无截止时间的旧任务" });
    const sql = readFileSync("drizzle/0006_backfill_plan_dates.sql", "utf8");

    await testDb.client.executeMultiple(sql);
    expect(await db.query.tasks.findFirst({ where: eq(tasks.id, id) })).toMatchObject({
      planDay: WEDNESDAY,
      planWeek: MONDAY,
    });
    expect(await db.query.tasks.findFirst({ where: eq(tasks.id, noDue) })).toMatchObject({
      planDay: null,
      planWeek: null,
    });

    // 用户调整过的行不被覆盖
    await db.update(tasks).set({ planDay: THURSDAY, planWeek: MONDAY }).where(eq(tasks.id, id));
    await testDb.client.executeMultiple(sql);
    expect(await db.query.tasks.findFirst({ where: eq(tasks.id, id) })).toMatchObject({
      planDay: THURSDAY,
    });
  });

  it("CHECK 拒绝「有计划日却没有归属周」", async () => {
    const id = await seed({ title: "合法任务" });
    await expect(
      db.update(tasks).set({ planDay: WEDNESDAY, planWeek: null }).where(eq(tasks.id, id)),
    ).rejects.toThrow();
  });
});

describe("日计划 getDayPlan（US1）", () => {
  it("只返回该日、未删除的任务，plan_week 前缀同时命中", async () => {
    await seed({ title: "当天", planDay: WEDNESDAY, planWeek: MONDAY });
    await seed({ title: "另一天", planDay: THURSDAY, planWeek: MONDAY });
    await seed({ title: "无归属" });
    await seed({
      title: "已删除",
      planDay: WEDNESDAY,
      planWeek: MONDAY,
      deletedAt: new Date(),
    });

    const data = await getDayPlan(WEDNESDAY, SH);
    expect(data.day).toBe(WEDNESDAY);
    expect(data.total).toBe(1);
    expect(data.tasks.map((t) => t.title)).toEqual(["当天"]);
    expect(data.tasks[0]).toMatchObject({ planDay: WEDNESDAY, planWeek: MONDAY });
  });
});

describe("周计划 getWeekPlan（US2）", () => {
  it("返回 7 天（含 0 的日期）与「待安排」分组，跨周不顺延", async () => {
    await seed({ title: "周三", planDay: WEDNESDAY, planWeek: MONDAY });
    await seed({ title: "待安排", planWeek: MONDAY });
    await seed({ title: "下周", planDay: "2026-11-09", planWeek: "2026-11-09" });

    const data = await getWeekPlan(MONDAY, SH);
    expect(data.days).toHaveLength(7);
    expect(data.days.map((d) => d.day)).toEqual([
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-07",
      "2026-11-08",
    ]);
    expect(data.days.map((d) => d.total)).toEqual([0, 0, 1, 0, 0, 0, 0]);
    expect(data.unassigned.map((t) => t.title)).toEqual(["待安排"]);
    expect(data.unassignedTotal).toBe(1);
  });
});

describe("日回顾 getDayReview（US3）", () => {
  it("只按完成时间归集、升序，计划日期与截止时间都不参与", async () => {
    await seed({
      title: "9点完成",
      planDay: THURSDAY,
      planWeek: MONDAY,
      completedAt: at("2026-11-04T09:20:00.000"),
    });
    await seed({
      title: "15点完成",
      completedAt: at("2026-11-04T15:40:00.000"),
    });
    await seed({
      title: "明天才完成",
      planDay: WEDNESDAY,
      planWeek: MONDAY,
      completedAt: at("2026-11-05T08:00:00.000"),
    });
    await seed({
      title: "在回收站",
      completedAt: at("2026-11-04T10:00:00.000"),
      deletedAt: new Date(),
    });

    const day = await getDayReview(WEDNESDAY, SH);
    expect(day.completedTotal).toBe(2);
    expect(day.tasks.map((t) => t.title)).toEqual(["9点完成", "15点完成"]);
    expect(day.tasks[0].completedAtLabel).toBe("09:20");

    const nextDay = await getDayReview(THURSDAY, SH);
    expect(nextDay.tasks.map((t) => t.title)).toEqual(["明天才完成"]);
  });

  it("撤销完成后从回顾移除，恢复后重新计入", async () => {
    const id = await seed({ title: "可撤销", completedAt: at("2026-11-04T09:20:00.000") });
    expect((await getDayReview(WEDNESDAY, SH)).completedTotal).toBe(1);

    await db.update(tasks).set({ completedAt: null }).where(eq(tasks.id, id));
    expect((await getDayReview(WEDNESDAY, SH)).completedTotal).toBe(0);

    await db
      .update(tasks)
      .set({ completedAt: at("2026-11-04T11:00:00.000") })
      .where(eq(tasks.id, id));
    expect((await getDayReview(WEDNESDAY, SH)).completedTotal).toBe(1);
  });
});

describe("周回顾 getWeekReview（US4）", () => {
  it("每日分布含 0，完成总数与计划完成比例是两个不同口径", async () => {
    await seed({
      title: "周一完成A",
      planDay: "2026-11-02",
      planWeek: MONDAY,
      completedAt: at("2026-11-02T09:00:00.000"),
    });
    await seed({
      title: "周一完成B",
      planDay: "2026-11-02",
      planWeek: MONDAY,
      completedAt: at("2026-11-02T10:00:00.000"),
    });
    await seed({
      title: "周三完成",
      planDay: WEDNESDAY,
      planWeek: MONDAY,
      completedAt: at("2026-11-04T15:00:00.000"),
    });
    await seed({
      title: "本周计划但下周才完成",
      planDay: WEDNESDAY,
      planWeek: MONDAY,
      completedAt: at("2026-11-09T09:00:00.000"),
    });
    await seed({ title: "本周未完成计划", planDay: THURSDAY, planWeek: MONDAY });
    await seed({
      title: "归属上周但本周完成",
      planDay: "2026-10-30",
      planWeek: "2026-10-26",
      completedAt: at("2026-11-03T09:00:00.000"),
    });

    const data = await getWeekReview(MONDAY, SH);
    expect(data.completedTotal).toBe(4);
    expect(data.days.map((d) => d.completedTotal)).toEqual([2, 1, 1, 0, 0, 0, 0]);
    // 归属该周的任务 5 条，其中 4 条已完成（含下周才完成的那条）
    expect(data.plannedTotal).toBe(5);
    expect(data.plannedDone).toBe(4);
    expect(data.percent).toBe(80);
  });

  it("plannedTotal 为 0 时百分比为 null", async () => {
    const data = await getWeekReview(MONDAY, SH);
    expect(data.percent).toBeNull();
    expect(data.completedTotal).toBe(0);
    expect(data.days).toHaveLength(7);
  });
});
