import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { projects, subtasks, tags, taskTags, tasks } from "@/db/schema";
import { resetTestDb, testDb } from "@/test/db";
import { fd } from "@/test/integration";
import { flushAfter, RedirectError } from "@/test/next-mocks";
import {
  completeTask,
  createTask,
  deleteTask,
  purgeTask,
  restoreTask,
  setWorkflowStatus,
  uncompleteTask,
  updateTask,
} from "./actions";
import { getTaskDetail, listTasks, listTrash } from "./queries";
import { purgeExpiredTrash } from "./trash";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/cache", async () => (await import("@/test/next-mocks")).nextCacheMock);
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);
vi.mock("next/headers", async () => (await import("@/test/next-mocks")).nextHeadersMock);
vi.mock("next/navigation", async () => (await import("@/test/next-mocks")).nextNavigationMock);

const db = testDb.db;
const DAY = 24 * 60 * 60 * 1000;

async function create(title = "买牛奶") {
  const requestId = crypto.randomUUID();
  const state = await createTask({}, fd({ requestId, title }));
  expect(state.ok).toBe(true);
  return requestId;
}

async function row(id: string) {
  return db.query.tasks.findFirst({ where: eq(tasks.id, id) });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("createTask", () => {
  it("creates a task using the request id and returns a fresh one", async () => {
    const requestId = crypto.randomUUID();
    const state = await createTask({}, fd({ requestId, title: "  买牛奶  " }));
    expect(state).toMatchObject({ ok: true });
    expect(state.requestId).toBeDefined();
    expect(state.requestId).not.toBe(requestId);
    const task = await row(requestId);
    expect(task).toMatchObject({ title: "买牛奶", workflowStatus: "todo", priority: "low" });
  });

  it("does not create duplicates when the same request is submitted twice", async () => {
    const requestId = crypto.randomUUID();
    await createTask({}, fd({ requestId, title: "买牛奶" }));
    const again = await createTask({}, fd({ requestId, title: "买牛奶" }));
    expect(again.ok).toBe(true);
    expect(await db.select().from(tasks)).toHaveLength(1);
  });

  it("rejects a blank title and returns the input", async () => {
    const requestId = crypto.randomUUID();
    const state = await createTask({}, fd({ requestId, title: "   ", notes: "备注" }));
    expect(state.ok).toBeUndefined();
    expect(state.fieldErrors?.title).toEqual(["请输入任务标题"]);
    expect(state.values).toMatchObject({ title: "   ", notes: "备注" });
    // 失败时沿用同一个 requestId，以便再次提交
    expect(state.requestId).toBe(requestId);
    expect(await db.select().from(tasks)).toHaveLength(0);
  });

  it("rejects an invalid request id", async () => {
    const state = await createTask({}, fd({ requestId: "nope", title: "x" }));
    expect(state.formError).toBe("请求无效");
  });
});

describe("updateTask", () => {
  it("updates title and notes", async () => {
    const id = await create();
    const state = await updateTask({}, fd({ id, title: "买牛奶和面包", notes: "全脂" }));
    expect(state.ok).toBe(true);
    expect(await row(id)).toMatchObject({ title: "买牛奶和面包", notes: "全脂" });
  });

  it("returns field errors and keeps input", async () => {
    const id = await create();
    const state = await updateTask({}, fd({ id, title: "", notes: "保留" }));
    expect(state.fieldErrors?.title).toEqual(["请输入任务标题"]);
    expect(state.values).toMatchObject({ title: "", notes: "保留" });
  });

  it("reports a missing task", async () => {
    const state = await updateTask({}, fd({ id: crypto.randomUUID(), title: "x" }));
    expect(state.formError).toBe("任务不存在或已被删除");
  });
});

describe("complete and uncomplete", () => {
  it("records the completion time and restores the previous status", async () => {
    const id = await create();
    await db.update(tasks).set({ workflowStatus: "in_progress" }).where(eq(tasks.id, id));

    expect(await completeTask({}, fd({ id }))).toMatchObject({ ok: true });
    expect((await row(id))?.completedAt).toBeInstanceOf(Date);

    await uncompleteTask(id);
    expect(await row(id)).toMatchObject({ completedAt: null, workflowStatus: "in_progress" });
  });

  it("refuses to complete a deleted task", async () => {
    const id = await create();
    await deleteTask({}, fd({ id }));
    expect(await completeTask({}, fd({ id }))).toMatchObject({
      formError: "任务不存在或已被删除",
    });
  });
});

describe("delete, restore and purge", () => {
  it("soft deletes into the trash and restores", async () => {
    const id = await create();
    const state = await deleteTask({}, fd({ id }));
    expect(state).toMatchObject({ ok: true });
    expect((await row(id))?.deletedAt).toBeInstanceOf(Date);
    expect((await listTasks()).open).toHaveLength(0);
    expect(await listTrash()).toMatchObject([{ id, title: "买牛奶" }]);

    await restoreTask(id);
    expect((await row(id))?.deletedAt).toBeNull();
    expect((await listTasks()).open.map((t) => t.id)).toEqual([id]);
  });

  it("redirects to the undo banner when submitted without JavaScript", async () => {
    const id = await create();
    const error = await deleteTask({}, fd({ id, nojs: "1" })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RedirectError);
    expect(error).toMatchObject({ url: `/?undo=${id}` });
    expect((await row(id))?.deletedAt).toBeInstanceOf(Date);
  });

  it("restores subtasks and tags together with the task", async () => {
    const id = await create();
    const [tag] = await db.select().from(tags).limit(1);
    await db.insert(taskTags).values({ taskId: id, tagId: tag.id });
    await db.insert(subtasks).values({ taskId: id, title: "子任务", position: 0 });

    await deleteTask({}, fd({ id }));
    await restoreTask(id);
    const [item] = (await listTasks()).open;
    expect(item.tags).toEqual([{ id: tag.id, name: tag.name }]);
    expect(item.progress).toEqual({ done: 0, total: 1, percent: 0 });
  });

  it("asks for confirmation before purging", async () => {
    const id = await create();
    await deleteTask({}, fd({ id }));
    expect(await purgeTask({}, fd({ id }))).toMatchObject({
      needsConfirm: { kind: "purge-task" },
    });
    expect(await row(id)).toBeDefined();
  });

  it("purges with confirmation, cascading to subtasks and tags", async () => {
    const id = await create();
    const [tag] = await db.select().from(tags).limit(1);
    await db.insert(taskTags).values({ taskId: id, tagId: tag.id });
    await db.insert(subtasks).values({ taskId: id, title: "子任务", position: 0 });
    await deleteTask({}, fd({ id }));

    expect(await purgeTask({}, fd({ id, confirm: "1" }))).toMatchObject({ ok: true });
    expect(await row(id)).toBeUndefined();
    expect(await db.select().from(subtasks)).toHaveLength(0);
    expect(await db.select().from(taskTags)).toHaveLength(0);
  });

  it("does not purge tasks that are not in the trash", async () => {
    const id = await create();
    expect(await purgeTask({}, fd({ id, confirm: "1" }))).toMatchObject({
      formError: "任务不存在或已被删除",
    });
    expect(await row(id)).toBeDefined();
  });

  it("hides and purges tasks deleted more than 30 days ago", async () => {
    const id = await create();
    await db
      .update(tasks)
      .set({ deletedAt: new Date(Date.now() - 31 * DAY) })
      .where(eq(tasks.id, id));
    expect(await listTrash()).toHaveLength(0);

    await restoreTask(id);
    expect((await row(id))?.deletedAt).not.toBeNull();

    await purgeExpiredTrash();
    expect(await row(id)).toBeUndefined();
  });

  it("schedules expired trash cleanup after each write", async () => {
    const id = await create();
    await db
      .update(tasks)
      .set({ deletedAt: new Date(Date.now() - 31 * DAY) })
      .where(eq(tasks.id, id));
    await create("另一个");
    await flushAfter();
    expect(await row(id)).toBeUndefined();
  });
});

describe("listTasks", () => {
  it("separates open and completed tasks", async () => {
    const a = await create("A");
    const b = await create("B");
    await completeTask({}, fd({ id: b }));
    const { open, completed } = await listTasks();
    expect(open.map((t) => t.id)).toEqual([a]);
    expect(completed.map((t) => t.id)).toEqual([b]);
    expect(completed[0].displayStatus).toBe("done");
  });
});

describe("categories", () => {
  async function presetTag(name: string) {
    return (await db.select().from(tags)).find((t) => t.name === name)!.id;
  }

  it("creates with priority, tags and project", async () => {
    const work = await presetTag("工作");
    const [project] = await db.insert(projects).values({ name: "搬家" }).returning();
    const requestId = crypto.randomUUID();
    const state = await createTask(
      {},
      fd({
        requestId,
        title: "打包",
        priority: "high",
        tagIds: [work, work],
        projectId: project.id,
      }),
    );
    expect(state.ok).toBe(true);
    const [item] = (await listTasks()).open;
    expect(item).toMatchObject({ priority: "high", projectName: "搬家" });
    expect(item.tags.map((t) => t.id)).toEqual([work]);
  });

  it("replaces tags and changes priority, project and status on update", async () => {
    const work = await presetTag("工作");
    const life = await presetTag("生活");
    const id = await create();
    await updateTask({}, fd({ id, title: "买牛奶", tagIds: [work] }));
    await updateTask(
      {},
      fd({
        id,
        title: "买牛奶",
        tagIds: [life],
        priority: "medium",
        workflowStatus: "in_progress",
      }),
    );
    const detail = await getTaskDetail(id);
    expect(detail?.tags.map((t) => t.id)).toEqual([life]);
    expect(detail).toMatchObject({
      priority: "medium",
      workflowStatus: "in_progress",
      projectId: null,
    });
  });

  it("rejects unknown tags or projects", async () => {
    const state = await createTask(
      {},
      fd({ requestId: crypto.randomUUID(), title: "x", tagIds: [crypto.randomUUID()] }),
    );
    expect(state.formError).toBe("请求无效");
    expect(await db.select().from(tasks)).toHaveLength(0);
  });

  it("switches between todo and in progress but not for completed tasks", async () => {
    const id = await create();
    await setWorkflowStatus(id, fd({ status: "in_progress" }));
    expect((await row(id))?.workflowStatus).toBe("in_progress");

    await completeTask({}, fd({ id }));
    await setWorkflowStatus(id, fd({ status: "todo" }));
    expect((await row(id))?.workflowStatus).toBe("in_progress");
  });
});
