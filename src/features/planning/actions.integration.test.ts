import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tasks } from "@/db/schema";
import { fd } from "@/test/integration";
import { resetTestDb, testDb } from "@/test/db";
import { cookieStore, nextCacheMock } from "@/test/next-mocks";
import { setTaskPlan } from "./actions";
import { getDayPlan, getWeekPlan } from "./queries";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/cache", async () => (await import("@/test/next-mocks")).nextCacheMock);
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);
vi.mock("next/headers", async () => (await import("@/test/next-mocks")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).nextNavigationMock);

const db = testDb.db;
const SH = "Asia/Shanghai";
const MONDAY = "2026-11-02";
const WEDNESDAY = "2026-11-04";
const NEXT_MONDAY = "2026-11-09";

beforeEach(async () => {
  await resetTestDb();
  cookieStore.tz = SH;
  nextCacheMock.revalidatePath.mockClear();
});

async function seed(planDay: string | null, planWeek: string | null) {
  const id = crypto.randomUUID();
  await db.insert(tasks).values({ id, title: "计划任务", planDay, planWeek });
  return id;
}

describe("setTaskPlan（FR-009/012/014/021）", () => {
  it("day choice writes both columns and derives the Monday", async () => {
    const id = await seed(null, null);
    expect(
      await setTaskPlan({}, fd({ id, planChoice: `day:${WEDNESDAY}`, returnDate: WEDNESDAY })),
    ).toMatchObject({ ok: true });
    expect(await db.query.tasks.findFirst({ where: eq(tasks.id, id) })).toMatchObject({
      planDay: WEDNESDAY,
      planWeek: MONDAY,
    });
    expect(nextCacheMock.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("week choice writes 待安排, and none clears both", async () => {
    const id = await seed(WEDNESDAY, MONDAY);
    expect(await setTaskPlan({}, fd({ id, planChoice: `week:${MONDAY}` }))).toMatchObject({
      ok: true,
    });
    expect(await db.query.tasks.findFirst({ where: eq(tasks.id, id) })).toMatchObject({
      planDay: null,
      planWeek: MONDAY,
    });

    expect(await setTaskPlan({}, fd({ id, planChoice: "none" }))).toMatchObject({ ok: true });
    expect(await db.query.tasks.findFirst({ where: eq(tasks.id, id) })).toMatchObject({
      planDay: null,
      planWeek: null,
    });
  });

  it("accepts the documented planScope/planDay/planWeek fields too", async () => {
    const id = await seed(null, null);
    expect(await setTaskPlan({}, fd({ id, planScope: "day", planDay: WEDNESDAY }))).toMatchObject({
      ok: true,
    });
    expect(await db.query.tasks.findFirst({ where: eq(tasks.id, id) })).toMatchObject({
      planDay: WEDNESDAY,
      planWeek: MONDAY,
    });
  });

  it("rejects illegal combinations without writing", async () => {
    const id = await seed(WEDNESDAY, MONDAY);
    expect(
      await setTaskPlan(
        {},
        fd({ id, planScope: "day", planDay: WEDNESDAY, planWeek: NEXT_MONDAY }),
      ),
    ).toMatchObject({ formError: "请求无效" });
    expect(await setTaskPlan({}, fd({ id, planScope: "none", planDay: WEDNESDAY }))).toMatchObject({
      formError: "请求无效",
    });
    expect(await db.query.tasks.findFirst({ where: eq(tasks.id, id) })).toMatchObject({
      planDay: WEDNESDAY,
      planWeek: MONDAY,
    });
  });

  it("rejects an invalid uuid and a deleted / missing task", async () => {
    const id = await seed(WEDNESDAY, MONDAY);
    expect(await setTaskPlan({}, fd({ id: "not-a-uuid", planChoice: "none" }))).toMatchObject({
      formError: "请求无效",
    });
    expect(
      await setTaskPlan({}, fd({ id: crypto.randomUUID(), planChoice: "none" })),
    ).toMatchObject({ formError: "任务不存在或已被删除" });

    await db.update(tasks).set({ deletedAt: new Date() }).where(eq(tasks.id, id));
    expect(await setTaskPlan({}, fd({ id, planChoice: "none" }))).toMatchObject({
      formError: "任务不存在或已被删除",
    });
  });

  it("moves a task across weeks but never rolls 待安排 over automatically", async () => {
    const dayTask = await seed(WEDNESDAY, MONDAY);
    const waiting = await seed(null, MONDAY);

    await setTaskPlan({}, fd({ id: dayTask, planChoice: `day:${NEXT_MONDAY}` }));
    expect((await getDayPlan(WEDNESDAY, SH)).tasks.map((t) => t.id)).not.toContain(dayTask);
    expect((await getDayPlan(NEXT_MONDAY, SH)).tasks.map((t) => t.id)).toContain(dayTask);

    const nextWeek = await getWeekPlan(NEXT_MONDAY, SH);
    expect(nextWeek.unassigned.map((t) => t.id)).not.toContain(waiting);
    expect((await getWeekPlan(MONDAY, SH)).unassigned.map((t) => t.id)).toContain(waiting);
  });

  it("changing the plan does not touch the due date or reminder columns", async () => {
    const id = await seed(null, null);
    const dueAt = new Date("2026-11-04T01:00:00.000Z");
    await db
      .update(tasks)
      .set({ dueAt, remindOffsetMin: 30, remindAt: new Date(dueAt.getTime() - 30 * 60_000) })
      .where(eq(tasks.id, id));

    await setTaskPlan({}, fd({ id, planChoice: `day:${WEDNESDAY}` }));
    expect(await db.query.tasks.findFirst({ where: eq(tasks.id, id) })).toMatchObject({
      dueAt,
      remindOffsetMin: 30,
      planDay: WEDNESDAY,
    });
  });
});
