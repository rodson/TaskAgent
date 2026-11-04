import { rmSync } from "node:fs";

// 每轮 E2E 从空库开始：三个视口共用一个数据库，反复运行会累积任务，让列表渲染和
// SC-003 的 1 秒搜索断言越来越慢。SQLite 的附属文件也要一起清掉。
for (const suffix of ["", "-wal", "-shm", "-journal"]) {
  rmSync(new URL(`../data/e2e.db${suffix}`, import.meta.url), { force: true });
}
