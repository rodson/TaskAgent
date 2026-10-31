import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { subtasks, tasks } from "@/db/schema";
import { resetTestDb, testDb } from "@/test/db";
import { fd } from "@/test/integration";
import {
  addSubtask,
  completeTask,
  createTask,
  deleteSubtask,
  deleteTask,
  moveSubtask,
  restoreTask,
  setSubtaskDone,
  updateSubtask,
} from "./actions";
import { getTaskDetail, listTasks } from "./queries";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/cache", async () => (await import("@/test/next-mocks")).nextCacheMock);
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);
vi.mock("next/headers", async () => (await import("@/test/next-mocks")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).nextNavigationMock);

const db = testDb.db;

beforeEach(async () => {
  await resetTestDb();
});

async function parent(title = "准备年会") {
  const requestId = crypto.randomUUID();
  await createTask({}, fd({ requestId, title }));
  return requestId;
}

async function add(taskId: string, ...titles: string[]) {
  for (const title of titles) {
    expect(await addSubtask({}, fd({ taskId, title }))).toMatchObject({ ok: true });
  }
  return db
    .select()
    .from(subtasks)
    .where(eq(subtasks.taskId, taskId))
    .orderBy(asc(subtasks.position));
}

const titlesOf = async (taskId: string) =>
  (await getTaskDetail(taskId))!.subtasks.map((s) => s.title);

describe("subtasks", () => {
  it("appends to the end", async () => {
    const id = await parent();
    const rows = await add(id, "订场地", "发邀请", "准备节目");
    expect(rows.map((r) => [r.title, r.position])).toEqual([
      ["订场地", 0],
      ["发邀请", 1],
      ["准备节目", 2],
    ]);
  });

  it("allows at most 100 subtasks", async () => {
    const id = await parent();
    await db
      .insert(subtasks)
      .values(Array.from({ length: 100 }, (_, i) => ({ taskId: id, title: `#${i}`, position: i })));
    expect(await addSubtask({}, fd({ taskId: id, title: "第 101 个" }))).toEqual({
      formError: "每个任务最多 100 个子任务",
      values: { title: "第 101 个" },
    });
  });

  it("rejects subtasks for missing or deleted tasks", async () => {
    const id = await parent();
    await deleteTask({}, fd({ id }));
    expect(await addSubtask({}, fd({ taskId: id, title: "x" }))).toMatchObject({
      formError: "任务不存在或已被删除",
    });
  });

  it("moves up and down, staying put at the edges", async () => {
    const id = await parent();
    const [a, , c] = await add(id, "A", "B", "C");
    await moveSubtask(c.id, fd({ direction: "up" }));
    expect(await titlesOf(id)).toEqual(["A", "C", "B"]);
    await moveSubtask(a.id, fd({ direction: "up" }));
    expect(await titlesOf(id)).toEqual(["A", "C", "B"]);
    await moveSubtask(a.id, fd({ direction: "down" }));
    expect(await titlesOf(id)).toEqual(["C", "A", "B"]);
    const last = (await getTaskDetail(id))!.subtasks.at(-1)!;
    await moveSubtask(last.id, fd({ direction: "down" }));
    expect(await titlesOf(id)).toEqual(["C", "A", "B"]);
  });

  it("sets completion idempotently", async () => {
    const id = await parent();
    const [a] = await add(id, "A", "B");
    await setSubtaskDone(a.id, fd({ done: "1" }));
    await setSubtaskDone(a.id, fd({ done: "1" }));
    expect((await getTaskDetail(id))!.subtasks[0].done).toBe(true);
    await setSubtaskDone(a.id, fd({ done: "0" }));
    expect((await getTaskDetail(id))!.subtasks[0].done).toBe(false);
  });

  it("renames and deletes", async () => {
    const id = await parent();
    const [a, b] = await add(id, "A", "B");
    expect(await updateSubtask({}, fd({ id: a.id, title: "A2" }))).toMatchObject({ ok: true });
    expect(await updateSubtask({}, fd({ id: a.id, title: " " }))).toMatchObject({
      fieldErrors: { title: ["请输入子任务标题"] },
    });
    await deleteSubtask(b.id);
    expect(await titlesOf(id)).toEqual(["A2"]);
  });

  it("reports progress in the list", async () => {
    const id = await parent();
    const [a] = await add(id, "A", "B", "C", "D");
    await setSubtaskDone(a.id, fd({ done: "1" }));
    const item = (await listTasks()).open.find((t) => t.id === id);
    expect(item?.progress).toEqual({ done: 1, total: 4, percent: 25 });

    const plain = await parent("无子任务");
    expect((await listTasks()).open.find((t) => t.id === plain)?.progress).toBeNull();
  });
});

describe("completing a task with subtasks", () => {
  it("asks for confirmation while subtasks are open", async () => {
    const id = await parent();
    const [a] = await add(id, "A", "B", "C");
    await setSubtaskDone(a.id, fd({ done: "1" }));
    expect(await completeTask({}, fd({ id }))).toEqual({
      needsConfirm: { kind: "complete-with-open-subtasks", count: 2 },
    });
    expect((await db.query.tasks.findFirst({ where: eq(tasks.id, id) }))?.completedAt).toBeNull();
  });

  it("completes the task and all subtasks at the same moment after confirming", async () => {
    const id = await parent();
    await add(id, "A", "B");
    expect(await completeTask({}, fd({ id, confirm: "1" }))).toMatchObject({ ok: true });
    const task = await db.query.tasks.findFirst({ where: eq(tasks.id, id) });
    const rows = await db.select().from(subtasks).where(eq(subtasks.taskId, id));
    expect(rows.every((r) => r.completedAt?.getTime() === task!.completedAt!.getTime())).toBe(true);
  });

  it("does not ask once all subtasks are done", async () => {
    const id = await parent();
    const [a] = await add(id, "A");
    await setSubtaskDone(a.id, fd({ done: "1" }));
    expect(await completeTask({}, fd({ id }))).toMatchObject({ ok: true });
  });

  it("restores subtasks and their state with the parent", async () => {
    const id = await parent();
    const [a] = await add(id, "A", "B");
    await setSubtaskDone(a.id, fd({ done: "1" }));
    await deleteTask({}, fd({ id }));
    await restoreTask(id);
    expect((await getTaskDetail(id))!.subtasks.map((s) => [s.title, s.done])).toEqual([
      ["A", true],
      ["B", false],
    ]);
  });
});
