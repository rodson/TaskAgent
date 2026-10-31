import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

import * as schema from "@/db/schema";

/**
 * 集成测试用的临时数据库：在系统临时目录建一个 libSQL 文件并执行全部迁移。
 *
 * 用法（在测试文件顶部）：
 *
 *   vi.mock("@/db", async () => ({ db: (await import("@/test/db")).testDb.db }));
 *   beforeEach(() => resetTestDb());
 *
 * libSQL 的每个连接默认开启外键约束，ON DELETE CASCADE / SET NULL 无需额外设置。
 */
export async function createTestDb() {
  const dir = mkdtempSync(join(tmpdir(), "taskagent-test-"));
  const client = createClient({ url: `file:${join(dir, "test.db")}` });
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return {
    db,
    client,
    cleanup() {
      client.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;

/** 每个测试文件（各自的模块实例）共享一个临时库 */
export const testDb = await createTestDb();

/** 清空业务数据并重新执行预置标签的种子迁移，使每个用例从迁移后的初始状态开始 */
export async function resetTestDb() {
  await testDb.client.executeMultiple(`
    DELETE FROM task_tags;
    DELETE FROM subtasks;
    DELETE FROM tasks;
    DELETE FROM recurrence_rules;
    DELETE FROM projects;
    DELETE FROM tags;
  `);
  await testDb.client.execute(seedPresetTagsSql);
}

// 种子迁移中插入预置标签的那条语句（另一条回填语句引用的旧列已在 0003 中删除）
const seedPresetTagsSql = readFileSync(
  join(
    "drizzle",
    readdirSync("drizzle").find((f) => f.includes("seed_preset_tags"))!,
  ),
  "utf8",
)
  .split("--> statement-breakpoint")
  .find((statement) => statement.includes("INSERT"))!;
