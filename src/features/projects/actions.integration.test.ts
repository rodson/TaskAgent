import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { projects, tasks } from "@/db/schema";
import { resetTestDb, testDb } from "@/test/db";
import { fd } from "@/test/integration";
import { createProject, deleteProject, renameProject, setProjectArchived } from "./actions";
import { getProjectSummary, listProjects } from "./queries";

vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
vi.mock("next/cache", async () => (await import("@/test/next-mocks")).nextCacheMock);
vi.mock("next/server", async () => (await import("@/test/next-mocks")).nextServerMock);

const db = testDb.db;

beforeEach(async () => {
  await resetTestDb();
});

async function newProject(name = "搬家") {
  const state = await createProject({}, fd({ name }));
  expect(state.ok).toBe(true);
  return state.project!.id;
}

describe("projects", () => {
  it("rejects duplicate names", async () => {
    await newProject("搬家");
    expect(await createProject({}, fd({ name: "搬家" }))).toMatchObject({
      fieldErrors: { name: ["项目已存在"] },
    });
  });

  it("renames", async () => {
    const id = await newProject();
    expect(await renameProject({}, fd({ id, name: "新家" }))).toMatchObject({ ok: true });
    expect((await listProjects()).active.map((p) => p.name)).toEqual(["新家"]);
  });

  it("archives and unarchives", async () => {
    const id = await newProject();
    await setProjectArchived(id, fd({ archived: "1" }));
    expect((await listProjects()).archived.map((p) => p.id)).toEqual([id]);
    await setProjectArchived(id, fd({ archived: "0" }));
    expect((await listProjects()).active.map((p) => p.id)).toEqual([id]);
  });

  it("confirms before deleting and unlinks tasks", async () => {
    const id = await newProject();
    const [task] = await db
      .insert(tasks)
      .values({ title: "打包", projectId: id })
      .returning({ id: tasks.id });

    expect(await deleteProject({}, fd({ id }))).toEqual({
      needsConfirm: { kind: "delete-project", count: 1 },
    });
    expect(await deleteProject({}, fd({ id, confirm: "1" }))).toMatchObject({ ok: true });
    expect(await db.select().from(projects).where(eq(projects.id, id))).toHaveLength(0);
    expect(
      (await db.query.tasks.findFirst({ where: eq(tasks.id, task.id) }))?.projectId,
    ).toBeNull();
  });

  it("summarises completion over non-deleted tasks", async () => {
    const id = await newProject();
    await db.insert(tasks).values([
      { title: "a", projectId: id, completedAt: new Date() },
      { title: "b", projectId: id },
      { title: "c", projectId: id, completedAt: new Date(), deletedAt: new Date() },
    ]);
    expect(await getProjectSummary(id)).toMatchObject({ name: "搬家", done: 1, total: 2 });
  });
});
