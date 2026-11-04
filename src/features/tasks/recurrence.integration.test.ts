import { and, eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { projects, recurrenceRules, subtasks, tags, taskTags, tasks } from "@/db/schema";
import { resetTestDb, testDb } from "@/test/db";
import { fd } from "@/test/integration";
import { cookieStore } from "@/test/next-mocks";
import {
  completeTask,
  createTask,
  deleteTask,
  restoreTask,
  uncompleteTask,
  updateTask,
} from "./actions";
import { nextOccurrence } from "./recurrence";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/cache", async () => (await import("@/test/next-mocks")).nextCacheMock);
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);
vi.mock("next/headers", async () => (await import("@/test/next-mocks")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).nextNavigationMock);

const db = testDb.db;
const SH = "Asia/Shanghai";
const HOUR = 60 * 60 * 1000;

// 2026-11-09（周一）09:00 上海时间，远在未来，避免“已过期”干扰
const MONDAY = "2026-11-09T01:00:00.000Z";
const TUESDAY = "2026-11-10T01:00:00.000Z";

beforeEach(async () => {
  await resetTestDb();
  cookieStore.tz = SH;
});

async function createRecurring(fields: Record<string, string | string[]> = {}) {
  const requestId = crypto.randomUUID();
  const state = await createTask(
    {},
    fd({
      requestId,
      title: "交周报",
      dueAt: MONDAY,
      dueHasTime: "1",
      recurrence: "weekly",
      weekdays: ["1"],
      ...fields,
    }),
  );
  expect(state.ok).toBe(true);
  return requestId;
}

const task = (id: string) => db.query.tasks.findFirst({ where: eq(tasks.id, id) });
const ruleOf = async (id: string) =>
  db.query.recurrenceRules.findFirst({
    where: eq(recurrenceRules.id, (await task(id))!.recurrenceRuleId!),
  });
const openInstances = (ruleId: string) =>
  db
    .select()
    .from(tasks)
    .where(
      and(eq(tasks.recurrenceRuleId, ruleId), isNull(tasks.completedAt), isNull(tasks.deletedAt)),
    );

/** 用详情表单会提交的完整字段更新任务 */
async function update(id: string, fields: Record<string, string | string[]>) {
  return updateTask(
    {},
    fd({
      id,
      title: "交周报",
      dueAt: MONDAY,
      dueHasTime: "1",
      recurrence: "weekly",
      weekdays: ["1"],
      ...fields,
    }),
  );
}

describe("completing a recurring task", () => {
  it("creates the next instance from the completion time, copying its content", async () => {
    const [project] = await db.insert(projects).values({ name: "工作项目" }).returning();
    const [tag] = await db.select().from(tags).limit(1);
    const id = await createRecurring({
      priority: "high",
      projectId: project.id,
      tagIds: [tag.id],
      remindOffsetMin: "30",
    });
    await db
      .update(tasks)
      .set({ notes: "备注", workflowStatus: "in_progress" })
      .where(eq(tasks.id, id));
    await db.insert(subtasks).values([
      { taskId: id, title: "写", position: 0, completedAt: new Date() },
      { taskId: id, title: "发", position: 1 },
    ]);

    const before = Date.now();
    expect(await completeTask({}, fd({ id, confirm: "1" }))).toMatchObject({ ok: true });

    const done = await task(id);
    const [next] = await openInstances(done!.recurrenceRuleId!);
    const rule = (await ruleOf(id))!;
    expect(next).toMatchObject({
      title: "交周报",
      notes: "备注",
      priority: "high",
      projectId: project.id,
      workflowStatus: "todo",
      dueHasTime: true,
      remindOffsetMin: 30,
      generatedFromTaskId: id,
    });
    expect(next.dueAt).toEqual(nextOccurrence(rule, done!.completedAt!, true));
    expect(next.dueAt!.getTime()).toBeGreaterThan(before);
    expect(next.remindAt).toEqual(new Date(next.dueAt!.getTime() - 30 * 60 * 1000));
    expect(await db.select().from(taskTags).where(eq(taskTags.taskId, next.id))).toHaveLength(1);
    const copied = await db.select().from(subtasks).where(eq(subtasks.taskId, next.id));
    expect(copied.map((s) => [s.title, s.position, s.completedAt])).toEqual([
      ["写", 0, null],
      ["发", 1, null],
    ]);
  });

  it("clears plan columns on the generated instance (003 R7)", async () => {
    const id = await createRecurring({ planScope: "day", planDay: "2026-11-09" });
    expect(await task(id)).toMatchObject({ planDay: "2026-11-09", planWeek: "2026-11-09" });

    await completeTask({}, fd({ id }));
    const ruleId = (await task(id))!.recurrenceRuleId!;
    const [next] = await openInstances(ruleId);
    expect(next).toMatchObject({ planDay: null, planWeek: null });
    // 原实例的计划归属保持不变
    expect(await task(id)).toMatchObject({ planDay: "2026-11-09" });
  });

  it("never allows two open instances of the same rule", async () => {
    const id = await createRecurring();
    const ruleId = (await task(id))!.recurrenceRuleId!;
    await expect(
      db.insert(tasks).values({ title: "重复", recurrenceRuleId: ruleId }),
    ).rejects.toThrow();
  });

  it("undo removes the generated instance", async () => {
    const id = await createRecurring();
    await completeTask({}, fd({ id }));
    const ruleId = (await task(id))!.recurrenceRuleId!;

    await uncompleteTask(id);
    const open = await openInstances(ruleId);
    expect(open.map((t) => t.id)).toEqual([id]);
  });

  it("undo turns the task into a plain one if the next instance was already completed", async () => {
    const id = await createRecurring();
    await completeTask({}, fd({ id }));
    const ruleId = (await task(id))!.recurrenceRuleId!;
    const [next] = await openInstances(ruleId);
    await completeTask({}, fd({ id: next.id }));

    await uncompleteTask(id);
    expect(await task(id)).toMatchObject({ completedAt: null, recurrenceRuleId: null });
    expect(await openInstances(ruleId)).toHaveLength(1);
  });
});

describe("deleting a recurring task", () => {
  it("asks for the scope first", async () => {
    const id = await createRecurring();
    expect(await deleteTask({}, fd({ id }))).toEqual({
      needsConfirm: { kind: "recurring-scope" },
    });
    expect((await task(id))?.deletedAt).toBeNull();
  });

  it("this occurrence only: deletes it and schedules the next from now", async () => {
    const id = await createRecurring();
    const ruleId = (await task(id))!.recurrenceRuleId!;
    const before = Date.now();
    expect(await deleteTask({}, fd({ id, scope: "this" }))).toMatchObject({ ok: true });

    expect((await task(id))?.deletedAt).toBeInstanceOf(Date);
    const [next] = await openInstances(ruleId);
    expect(next.dueAt!.getTime()).toBeGreaterThan(before);
  });

  it("stop repeating: deletes it and stops the rule", async () => {
    const id = await createRecurring();
    const ruleId = (await task(id))!.recurrenceRuleId!;
    await deleteTask({}, fd({ id, scope: "stop" }));

    expect(await openInstances(ruleId)).toHaveLength(0);
    expect((await ruleOf(id))?.stoppedAt).toBeInstanceOf(Date);
  });

  it("restores as a plain task when another open instance exists", async () => {
    const id = await createRecurring();
    await deleteTask({}, fd({ id, scope: "this" }));
    await restoreTask(id);
    expect(await task(id)).toMatchObject({ deletedAt: null, recurrenceRuleId: null });
  });

  it("restores as a plain task when the rule was stopped", async () => {
    const id = await createRecurring();
    await deleteTask({}, fd({ id, scope: "stop" }));
    await restoreTask(id);
    expect(await task(id)).toMatchObject({ deletedAt: null, recurrenceRuleId: null });
  });
});

describe("editing a recurring task", () => {
  it("asks for the scope when the due date changes", async () => {
    const id = await createRecurring();
    const state = await update(id, { dueAt: TUESDAY });
    expect(state.needsConfirm).toEqual({ kind: "recurring-scope" });
    // 保留输入，供确认后重新提交
    expect(state.values?.dueAt).toBe(TUESDAY);
    expect((await task(id))?.dueAt?.toISOString()).toBe(MONDAY);
  });

  it("this occurrence only: moves the due date and keeps the rule", async () => {
    const id = await createRecurring();
    expect(await update(id, { dueAt: TUESDAY, scope: "this" })).toMatchObject({ ok: true });
    expect((await task(id))?.dueAt?.toISOString()).toBe(TUESDAY);
    expect((await ruleOf(id))?.weekdays).toBe(0b10); // 周一
  });

  it("this and following (weekly): replaces the old weekday with the new one", async () => {
    const id = await createRecurring({ weekdays: ["1", "3"] });
    await update(id, { dueAt: TUESDAY, weekdays: ["1", "3"], scope: "future" });
    expect((await ruleOf(id))?.weekdays).toBe(0b1100); // 周二、周三
  });

  it("this and following (monthly): uses the new day of month", async () => {
    const id = await createRecurring({ recurrence: "monthly", monthDay: "9", weekdays: [] });
    await update(id, {
      recurrence: "monthly",
      monthDay: "9",
      weekdays: [],
      dueAt: TUESDAY,
      scope: "future",
    });
    expect((await ruleOf(id))?.monthDay).toBe(10);
  });

  it("this and following (daily): keeps the rule", async () => {
    const id = await createRecurring({ recurrence: "daily", weekdays: [] });
    await update(id, { recurrence: "daily", weekdays: [], dueAt: TUESDAY, scope: "future" });
    expect(await ruleOf(id)).toMatchObject({ frequency: "daily" });
    expect((await task(id))?.dueAt?.toISOString()).toBe(TUESDAY);
  });

  it("changing the rule itself does not ask and keeps the due date", async () => {
    const id = await createRecurring();
    const state = await update(id, { recurrence: "daily", weekdays: [] });
    expect(state).toMatchObject({ ok: true });
    expect(state.needsConfirm).toBeUndefined();
    expect(await ruleOf(id)).toMatchObject({ frequency: "daily", weekdays: null });
    expect((await task(id))?.dueAt?.toISOString()).toBe(MONDAY);
  });

  it("clearing the due date also stops repeating", async () => {
    const id = await createRecurring();
    const ruleId = (await task(id))!.recurrenceRuleId!;
    await updateTask({}, fd({ id, title: "交周报", dueAt: "none" }));
    expect(await task(id)).toMatchObject({ dueAt: null, recurrenceRuleId: null });
    const rule = await db.query.recurrenceRules.findFirst({
      where: eq(recurrenceRules.id, ruleId),
    });
    expect(rule?.stoppedAt).toBeInstanceOf(Date);
  });

  it("adds a rule to a plain task", async () => {
    const requestId = crypto.randomUUID();
    await createTask({}, fd({ requestId, title: "喝水", dueAt: iso(HOUR), dueHasTime: "1" }));
    await updateTask(
      {},
      fd({ id: requestId, title: "喝水", dueAt: iso(HOUR), dueHasTime: "1", recurrence: "daily" }),
    );
    expect(await ruleOf(requestId)).toMatchObject({ frequency: "daily", timezone: SH });
  });
});

function iso(offsetMs: number) {
  return new Date(Date.now() + offsetMs).toISOString();
}
