import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tasks } from "@/db/schema";
import { resetTestDb, testDb } from "@/test/db";
import { fd } from "@/test/integration";
import { cookieStore } from "@/test/next-mocks";
import { completeTask, createTask, deleteTask, markRemindersSeen, updateTask } from "./actions";
import { parseDueText } from "./due-parser";
import { getDueReminders, getOverdueCount } from "./queries";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/cache", async () => (await import("@/test/next-mocks")).nextCacheMock);
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);
vi.mock("next/headers", async () => (await import("@/test/next-mocks")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).nextNavigationMock);

const db = testDb.db;
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

async function create(fields: Record<string, string>) {
  const requestId = crypto.randomUUID();
  const state = await createTask({}, fd({ requestId, title: "交周报", ...fields }));
  return { id: requestId, state };
}

const row = (id: string) => db.query.tasks.findFirst({ where: eq(tasks.id, id) });
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

beforeEach(async () => {
  await resetTestDb();
  cookieStore.tz = "Asia/Shanghai";
});

describe("due dates", () => {
  it("parses relative text on the server in the user's time zone", async () => {
    const { id, state } = await create({ dueText: "明天下午3点" });
    expect(state.ok).toBe(true);
    const expected = parseDueText("明天下午3点", new Date(), "Asia/Shanghai");
    expect(expected.ok && (await row(id))?.dueAt).toEqual(expected.ok && expected.dueAt);
    expect((await row(id))?.dueHasTime).toBe(true);
  });

  it("uses the tz cookie", async () => {
    cookieStore.tz = "America/New_York";
    const { id } = await create({ dueLocal: "2026-11-05T14:00" });
    expect((await row(id))?.dueAt?.toISOString()).toBe("2026-11-05T19:00:00.000Z");
  });

  it("stores date-only due dates at the end of the local day", async () => {
    const { id } = await create({ dueAt: "2026-11-05T02:00:00.000Z", dueHasTime: "0" });
    expect(await row(id)).toMatchObject({
      dueAt: new Date("2026-11-05T15:59:59.999Z"),
      dueHasTime: false,
    });
  });

  it("rejects unrecognised text with examples and keeps the input", async () => {
    const { id, state } = await create({ dueText: "过阵子" });
    expect(state.fieldErrors?.dueText?.[0]).toMatch(/明天下午3点/);
    expect(state.values?.dueText).toBe("过阵子");
    expect(await row(id)).toBeUndefined();
  });

  it("saves past due dates with a warning", async () => {
    const { id, state } = await create({ dueAt: iso(-HOUR), dueHasTime: "1" });
    expect(state).toMatchObject({ ok: true, warning: "截止时间早于当前时间" });
    expect(await row(id)).toBeDefined();
  });

  it("counts overdue tasks for the sidebar", async () => {
    await create({ dueAt: iso(-HOUR), dueHasTime: "1" });
    const { id } = await create({ dueAt: iso(-HOUR), dueHasTime: "1" });
    await completeTask({}, fd({ id }));
    await create({ dueAt: iso(HOUR), dueHasTime: "1" });
    expect(await getOverdueCount()).toBe(1);
  });
});

describe("reminders", () => {
  it("computes remind_at from the offset", async () => {
    const due = iso(2 * HOUR);
    const { id } = await create({ dueAt: due, dueHasTime: "1", remindOffsetMin: "30" });
    expect(await row(id)).toMatchObject({
      remindOffsetMin: 30,
      remindAt: new Date(Date.parse(due) - 30 * MIN),
    });
  });

  it("converts a custom reminder time into an offset that moves with the due date", async () => {
    const due = iso(5 * HOUR);
    const { id } = await create({
      dueAt: due,
      dueHasTime: "1",
      remindOffsetMin: "custom",
      remindAt: new Date(Date.parse(due) - HOUR).toISOString(),
    });
    expect((await row(id))?.remindOffsetMin).toBe(60);

    const later = iso(29 * HOUR);
    await updateTask(
      {},
      fd({ id, title: "交周报", dueAt: later, dueHasTime: "1", remindOffsetMin: "60" }),
    );
    expect((await row(id))?.remindAt).toEqual(new Date(Date.parse(later) - HOUR));
  });

  it("rejects custom reminders after the due time", async () => {
    const due = iso(HOUR);
    const { state } = await create({
      dueAt: due,
      dueHasTime: "1",
      remindOffsetMin: "custom",
      remindAt: iso(2 * HOUR),
    });
    expect(state.fieldErrors?.remindOffsetMin).toEqual(["提醒时间不能晚于截止时间"]);
  });

  it("rejects reminders when relative text only gives a date", async () => {
    const { state } = await create({ dueText: "明天", remindOffsetMin: "0" });
    expect(state.fieldErrors?.remindOffsetMin).toEqual(["只设日期的任务不能设置提醒"]);
  });

  it("re-arms the reminder when the time changes", async () => {
    const due = iso(2 * HOUR);
    const { id } = await create({ dueAt: due, dueHasTime: "1", remindOffsetMin: "0" });
    await db.update(tasks).set({ reminderSeenAt: new Date() }).where(eq(tasks.id, id));

    await updateTask(
      {},
      fd({ id, title: "交周报", dueAt: due, dueHasTime: "1", remindOffsetMin: "0" }),
    );
    expect((await row(id))?.reminderSeenAt).not.toBeNull();

    await updateTask(
      {},
      fd({ id, title: "交周报", dueAt: due, dueHasTime: "1", remindOffsetMin: "5" }),
    );
    expect((await row(id))?.reminderSeenAt).toBeNull();
  });

  it("clears the reminder when the due date is cleared or becomes date-only", async () => {
    const { id } = await create({ dueAt: iso(2 * HOUR), dueHasTime: "1", remindOffsetMin: "0" });
    await updateTask({}, fd({ id, title: "交周报", dueAt: iso(26 * HOUR), dueHasTime: "0" }));
    expect(await row(id)).toMatchObject({
      dueHasTime: false,
      remindOffsetMin: null,
      remindAt: null,
    });

    const other = await create({ dueAt: iso(2 * HOUR), dueHasTime: "1", remindOffsetMin: "0" });
    await updateTask({}, fd({ id: other.id, title: "交周报", dueAt: "none" }));
    expect(await row(other.id)).toMatchObject({
      dueAt: null,
      remindOffsetMin: null,
      remindAt: null,
    });
  });

  it("cancels pending reminders on complete and delete", async () => {
    const a = await create({ dueAt: iso(2 * HOUR), dueHasTime: "1", remindOffsetMin: "0" });
    const b = await create({ dueAt: iso(2 * HOUR), dueHasTime: "1", remindOffsetMin: "0" });
    await completeTask({}, fd({ id: a.id }));
    await deleteTask({}, fd({ id: b.id }));
    expect((await row(a.id))?.remindAt).toBeNull();
    expect((await row(b.id))?.remindAt).toBeNull();
  });
});

describe("getDueReminders and markRemindersSeen", () => {
  it("returns unseen due reminders and those in the next 24 hours", async () => {
    const due = await create({ dueAt: iso(10 * MIN), dueHasTime: "1", remindOffsetMin: "30" });
    const soon = await create({ dueAt: iso(3 * HOUR), dueHasTime: "1", remindOffsetMin: "0" });
    await create({ dueAt: iso(30 * HOUR), dueHasTime: "1", remindOffsetMin: "0" });
    const seen = await create({ dueAt: iso(10 * MIN), dueHasTime: "1", remindOffsetMin: "30" });
    await db.update(tasks).set({ reminderSeenAt: new Date() }).where(eq(tasks.id, seen.id));
    const done = await create({ dueAt: iso(10 * MIN), dueHasTime: "1", remindOffsetMin: "30" });
    await db.update(tasks).set({ completedAt: new Date() }).where(eq(tasks.id, done.id));

    const reminders = await getDueReminders();
    expect(reminders.map((r) => r.taskId).sort()).toEqual([due.id, soon.id].sort());
    expect(reminders.find((r) => r.taskId === due.id)).toMatchObject({
      title: "交周报",
      dueHasTime: true,
    });
  });

  it("marks reminders as seen so they are not shown again", async () => {
    const { id } = await create({ dueAt: iso(10 * MIN), dueHasTime: "1", remindOffsetMin: "30" });
    await markRemindersSeen([id]);
    expect((await row(id))?.reminderSeenAt).toBeInstanceOf(Date);
    expect(await getDueReminders()).toEqual([]);
  });

  it("ignores invalid input", async () => {
    const { id } = await create({ dueAt: iso(10 * MIN), dueHasTime: "1", remindOffsetMin: "30" });
    await markRemindersSeen([id, "x"]);
    await markRemindersSeen(Array.from({ length: 51 }, () => id));
    expect((await row(id))?.reminderSeenAt).toBeNull();
  });
});
