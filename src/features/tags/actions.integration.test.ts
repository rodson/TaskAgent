import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tags, taskTags, tasks } from "@/db/schema";
import { resetTestDb, testDb } from "@/test/db";
import { fd } from "@/test/integration";
import { createTag, deleteTag, renameTag } from "./actions";
import { listTags } from "./queries";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/cache", async () => (await import("@/test/next-mocks")).nextCacheMock);
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);

const db = testDb.db;

beforeEach(async () => {
  await resetTestDb();
});

async function taskWithTag(tagId: string, deleted = false) {
  const [task] = await db
    .insert(tasks)
    .values({ title: "t", deletedAt: deleted ? new Date() : null })
    .returning({ id: tasks.id });
  await db.insert(taskTags).values({ taskId: task.id, tagId });
  return task.id;
}

describe("tags", () => {
  it("lists the preset tags", async () => {
    const names = (await listTags()).map((t) => t.name).sort();
    expect(names).toEqual(["学习", "工作", "生活"].sort());
    expect((await listTags()).every((t) => t.isPreset)).toBe(true);
  });

  it("creates a tag and returns it", async () => {
    const state = await createTag({}, fd({ name: " 健身 " }));
    expect(state.ok).toBe(true);
    expect(state.tag).toMatchObject({ name: "健身" });
  });

  it("rejects duplicate names case-insensitively", async () => {
    await createTag({}, fd({ name: "Work" }));
    const state = await createTag({}, fd({ name: "work" }));
    expect(state.fieldErrors?.name).toEqual(["标签已存在"]);
    expect(state.values).toEqual({ name: "work" });
  });

  it("renames, including preset tags", async () => {
    const preset = (await listTags()).find((t) => t.name === "工作")!;
    expect(await renameTag({}, fd({ id: preset.id, name: "上班" }))).toMatchObject({ ok: true });
    const other = (await listTags()).find((t) => t.name === "生活")!;
    expect(await renameTag({}, fd({ id: other.id, name: "上班" }))).toMatchObject({
      fieldErrors: { name: ["标签已存在"] },
    });
  });

  it("asks for confirmation with the affected task count, then keeps the tasks", async () => {
    const tag = (await listTags()).find((t) => t.name === "工作")!;
    const a = await taskWithTag(tag.id);
    await taskWithTag(tag.id);
    await taskWithTag(tag.id, true); // 回收站中的任务不计入

    expect(await deleteTag({}, fd({ id: tag.id }))).toEqual({
      needsConfirm: { kind: "delete-tag", count: 2 },
    });
    expect(await deleteTag({}, fd({ id: tag.id, confirm: "1" }))).toMatchObject({ ok: true });
    expect(await db.select().from(tags).where(eq(tags.id, tag.id))).toHaveLength(0);
    expect(await db.select().from(taskTags)).toHaveLength(0);
    expect(await db.query.tasks.findFirst({ where: eq(tasks.id, a) })).toBeDefined();
  });

  it("deletes unused tags without confirmation", async () => {
    const created = await createTag({}, fd({ name: "临时" }));
    expect(await deleteTag({}, fd({ id: created.tag!.id }))).toMatchObject({ ok: true });
  });

  it("counts only non-deleted tasks", async () => {
    const tag = (await listTags()).find((t) => t.name === "学习")!;
    await taskWithTag(tag.id);
    await taskWithTag(tag.id, true);
    expect((await listTags()).find((t) => t.id === tag.id)?.taskCount).toBe(1);
  });
});
