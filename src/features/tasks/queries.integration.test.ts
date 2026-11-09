import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { projects, subtasks, tags, taskTags, tasks, type NewTask } from "@/db/schema";
import { resetTestDb, testDb } from "@/test/db";
import { cookieStore } from "@/test/next-mocks";
import { getProjectSummary } from "@/features/projects/queries";
import { listTasks } from "./queries";
import { listQuerySchema, type ListQuery } from "./validation";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);
vi.mock("next/headers", async () => (await import("@/test/next-mocks")).nextHeadersMock);

const db = testDb.db;
const HOUR = 60 * 60 * 1000;
const SH = "Asia/Shanghai";
// 2026-11-04 12:00 Asia/Shanghai（周三），本地日与周一至周日边界均为已知 UTC 时刻
const NOW = new Date("2026-11-04T04:00:00.000Z");
const DAY_START = new Date("2026-11-03T16:00:00.000Z");
const DAY_END = new Date("2026-11-04T16:00:00.000Z");
const WEEK_START = new Date("2026-11-01T16:00:00.000Z");
const WEEK_END = new Date("2026-11-08T16:00:00.000Z");

let work: string;
let life: string;

async function task(values: Partial<NewTask> & { title: string }, tagIds: string[] = []) {
  const [row] = await db.insert(tasks).values(values).returning({ id: tasks.id });
  for (const tagId of tagIds) await db.insert(taskTags).values({ taskId: row.id, tagId });
  return row.id;
}

const query = (q: Record<string, string | string[]>): ListQuery => listQuerySchema.parse(q);
const titles = (items: { title: string }[]) => items.map((t) => t.title);

beforeEach(async () => {
  await resetTestDb();
  const all = await db.select().from(tags);
  work = all.find((t) => t.name === "工作")!.id;
  life = all.find((t) => t.name === "生活")!.id;
});

describe("listTasks filters", () => {
  it("ORs within a dimension and ANDs across dimensions", async () => {
    await task({ title: "A", priority: "high" }, [work]);
    await task({ title: "B", priority: "low" }, [work]);
    await task({ title: "C", priority: "high" }, [life]);
    await task({ title: "D", priority: "medium" });

    expect(titles((await listTasks(query({ tag: [work, life] }))).open).sort()).toEqual([
      "A",
      "B",
      "C",
    ]);
    expect(titles((await listTasks(query({ tag: work, priority: "high" }))).open)).toEqual(["A"]);
    expect(titles((await listTasks(query({ priority: ["high", "medium"] }))).open).sort()).toEqual([
      "A",
      "C",
      "D",
    ]);
  });

  it("matches the display status; todo excludes overdue todos", async () => {
    await task({ title: "待办" });
    await task({ title: "进行中", workflowStatus: "in_progress" });
    await task({ title: "延期", dueAt: new Date(Date.now() - HOUR) });
    await task({ title: "完成", completedAt: new Date() });

    expect(titles((await listTasks(query({ status: "todo" }))).open)).toEqual(["待办"]);
    expect(titles((await listTasks(query({ status: "overdue" }))).open)).toEqual(["延期"]);
    expect(
      titles((await listTasks(query({ status: ["todo", "in_progress"] }))).open).sort(),
    ).toEqual(["待办", "进行中"]);
  });

  it("lists completed tasks in the main results when filtering by done", async () => {
    await task({ title: "待办" });
    await task({ title: "完成", completedAt: new Date() });
    const result = await listTasks(query({ status: "done" }));
    expect(titles(result.open)).toEqual(["完成"]);
    expect(result.completed).toEqual([]);
  });

  it("filters the completed group by everything except status", async () => {
    await task({ title: "工作完成", completedAt: new Date() }, [work]);
    await task({ title: "生活完成", completedAt: new Date() }, [life]);
    const result = await listTasks(query({ tag: work }));
    expect(titles(result.completed)).toEqual(["工作完成"]);
  });

  it("searches title, notes and subtask titles, case-insensitively for English", async () => {
    await task({ title: "Expense report" });
    await task({ title: "备注命中", notes: "记得报销" });
    const withSubtask = await task({ title: "子任务命中" });
    await db.insert(subtasks).values({ taskId: withSubtask, title: "提交报销单", position: 0 });
    await task({ title: "无关" });

    expect(titles((await listTasks(query({ q: "报销" }))).open).sort()).toEqual([
      "备注命中",
      "子任务命中",
    ]);
    expect(titles((await listTasks(query({ q: "EXPENSE" }))).open)).toEqual(["Expense report"]);
  });

  it("treats % and _ literally and combines search with filters", async () => {
    await task({ title: "100% done" }, [work]);
    await task({ title: "100 done" });
    await task({ title: "a_b" });
    await task({ title: "axb" });

    expect(titles((await listTasks(query({ q: "100%" }))).open)).toEqual(["100% done"]);
    expect(titles((await listTasks(query({ q: "a_b" }))).open)).toEqual(["a_b"]);
    expect(titles((await listTasks(query({ q: "done", tag: life }))).open)).toEqual([]);
  });

  it("excludes trashed tasks from search", async () => {
    await task({ title: "报销", deletedAt: new Date() });
    expect((await listTasks(query({ q: "报销" }))).open).toEqual([]);
  });

  it("shows archived project tasks only in that project's view", async () => {
    const [archived] = await db
      .insert(projects)
      .values({ name: "旧项目", archivedAt: new Date() })
      .returning({ id: projects.id });
    await task({ title: "归档中的任务", projectId: archived.id });
    await task({ title: "普通任务" });

    expect(titles((await listTasks(query({}))).open)).toEqual(["普通任务"]);
    expect(titles((await listTasks(query({ q: "任务" }))).open)).toEqual(["普通任务"]);
    expect(titles((await listTasks(query({ project: archived.id }))).open)).toEqual([
      "归档中的任务",
    ]);
  });
});

describe("listTasks sorting", () => {
  beforeEach(async () => {
    const now = Date.now();
    await task({ title: "无截止-旧", createdAt: new Date(now - 3 * HOUR), priority: "medium" });
    await task({ title: "无截止-新", createdAt: new Date(now - HOUR), priority: "low" });
    await task({
      title: "后天",
      dueAt: new Date(now + 48 * HOUR),
      createdAt: new Date(now - 2 * HOUR),
      priority: "high",
    });
    await task({
      title: "明天",
      dueAt: new Date(now + 24 * HOUR),
      createdAt: new Date(now - 4 * HOUR),
      priority: "low",
    });
  });

  it("sorts by due date by default", async () => {
    expect(titles((await listTasks(query({}))).open)).toEqual([
      "明天",
      "后天",
      "无截止-新",
      "无截止-旧",
    ]);
  });

  it("sorts by priority high → medium → low", async () => {
    expect(titles((await listTasks(query({ sort: "priority" }))).open)).toEqual([
      "后天",
      "无截止-旧",
      "明天",
      "无截止-新",
    ]);
  });

  it("sorts by creation time, newest first", async () => {
    expect(titles((await listTasks(query({ sort: "created" }))).open)).toEqual([
      "无截止-新",
      "后天",
      "无截止-旧",
      "明天",
    ]);
  });
});

describe("listTasks due range filters", () => {
  beforeEach(() => {
    cookieStore.tz = SH;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    cookieStore.tz = undefined;
  });

  it("filters today by the half-open local due date range", async () => {
    await task({ title: "今天开始", dueAt: DAY_START });
    await task({ title: "今天结束前", dueAt: new Date(DAY_END.getTime() - 1) });
    await task({ title: "昨天", dueAt: new Date(DAY_START.getTime() - 1) });
    await task({ title: "明天", dueAt: DAY_END });
    await task({ title: "无截止" });

    expect(titles((await listTasks(query({ due: "today" }))).open).sort()).toEqual(
      ["今天开始", "今天结束前"].sort(),
    );
    expect(titles((await listTasks(query({ due: "today", status: "overdue" }))).open)).toEqual([
      "今天开始",
    ]);
  });

  it("filters the current week and keeps in-range overdue tasks", async () => {
    await task({ title: "上周日", dueAt: new Date(WEEK_START.getTime() - 1) });
    await task({ title: "本周一", dueAt: WEEK_START });
    await task({ title: "本周内已逾期", dueAt: new Date(NOW.getTime() - HOUR) });
    await task({ title: "本周日", dueAt: new Date(WEEK_END.getTime() - 1) });
    await task({ title: "下周一", dueAt: WEEK_END });
    await task({ title: "无截止" });

    expect(titles((await listTasks(query({ due: "week" }))).open).sort()).toEqual(
      ["本周一", "本周内已逾期", "本周日"].sort(),
    );
  });

  it("combines the due range with other filters and applies it to completed tasks", async () => {
    await task(
      {
        title: "季度命中",
        dueAt: new Date(DAY_END.getTime() - 1),
        priority: "high",
        workflowStatus: "in_progress",
      },
      [work],
    );
    await task(
      {
        title: "季度优先级不符",
        dueAt: new Date(DAY_END.getTime() - 1),
        workflowStatus: "in_progress",
      },
      [work],
    );
    await task(
      {
        title: "季度日期不符",
        dueAt: DAY_END,
        priority: "high",
        workflowStatus: "in_progress",
      },
      [work],
    );
    await task(
      {
        title: "季度完成今天",
        dueAt: DAY_START,
        completedAt: NOW,
        priority: "high",
        workflowStatus: "in_progress",
      },
      [work],
    );
    await task(
      {
        title: "季度完成昨天",
        dueAt: new Date(DAY_START.getTime() - 1),
        completedAt: NOW,
        priority: "high",
        workflowStatus: "in_progress",
      },
      [work],
    );

    const result = await listTasks(
      query({ due: "today", q: "季度", tag: work, priority: "high", status: "in_progress" }),
    );
    expect(titles(result.open)).toEqual(["季度命中"]);
    expect(titles(result.completed)).toEqual(["季度完成今天"]);
  });
});

describe("getProjectSummary", () => {
  it("returns null for unknown projects", async () => {
    expect(await getProjectSummary(crypto.randomUUID())).toBeNull();
  });
});
