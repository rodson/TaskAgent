# 数据模型：按天与按周的任务计划与回顾

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Research**: [research.md](./research.md)

沿用 [001 data-model.md](../001-task-management/data-model.md) 的全局约定：所有时间字段为 UTC 毫秒时间戳（Drizzle `integer(..., { mode: "timestamp_ms" })`），显示与归集时按用户时区换算；主键为 UUID 字符串；表名、列名 snake_case，TypeScript 字段 camelCase。

**本功能不新增表**，只给 `tasks` 增加两个**本地日历日字符串列** `TEXT`（`YYYY-MM-DD`，不含时区、不含时刻）——理由见 [research.md R1](./research.md#r1-计划归属的存储形态)。其余表（`projects`、`tags`、`task_tags`、`subtasks`、`recurrence_rules`）结构不变。

## 关系总览

```text
projects 1 ──── * tasks * ──── * tags           (经 task_tags)
                   │ 1
                   ├──── * subtasks
                   │ *
recurrence_rules 1 ┘                            (tasks.recurrence_rule_id)
tasks.generated_from_task_id ──> tasks.id       (重复任务的上一实例)

plan_day / plan_week 是 tasks 上的标量属性，不是关系；
PlanDay / PlanWeek / 完成记录 / 回顾统计均为视图派生量，不落库。
```

---

## tasks（新增字段）

| 字段       | 列名        | 类型 | 约束 / 默认值                       | 说明                                                     |
| ---------- | ----------- | ---- | ----------------------------------- | -------------------------------------------------------- |
| `planDay`  | `plan_day`  | text | 可空，`YYYY-MM-DD` 合法日历日       | 用户安排在哪一天做；`NULL` 表示未指定具体日期（FR-002）  |
| `planWeek` | `plan_week` | text | 可空，`YYYY-MM-DD` 且必须是**周一** | 任务所属周的周一日期；有任意计划归属时必填（FR-001/002） |

**四种合法组合与视图归属**

| `plan_day` | `plan_week`    | 语义                 | 日计划视图 | 周计划视图         | 需求               |
| ---------- | -------------- | -------------------- | ---------- | ------------------ | ------------------ |
| `NULL`     | `NULL`         | 无计划归属           | 不出现     | 不出现             | FR-002、FR-023     |
| 某日 D     | D 所在周的周一 | 归属某一天           | D 当天     | 该周的 D 分组      | FR-007、FR-010     |
| `NULL`     | 某周一 M       | 归属该周但「待安排」 | 不出现     | 该周「待安排」分组 | FR-002、FR-011/014 |
| 某日       | `NULL`         | **非法**             | —          | —                  | 写入时拒绝         |

**不变式**

1. `plan_day IS NOT NULL` ⇒ `plan_week = toWeekStart(plan_day)`，由服务端在写操作时推导，不接受客户端直接传 `plan_week` 与 `plan_day` 的组合（只传 `planScope=day` + `planDay`，或 `planScope=week` + `planWeek`）。
2. `plan_week` 非空时必须是某个周一；`NULL/NULL` 是合法的「无归属」，也表示用户显式清除了计划（FR-009）。
3. 一周 = 周一至周日；跨年周以**周一所在年份**归属，界面显示完整起止日期（含年份），见 Edge Case。
4. `plan_day` / `plan_week` 与 `due_at`、`due_has_time`、`remind_at`、`reminder_seen_at`、`recurrence_rule_id` **完全独立**：修改或清除任一方不得改动另一方（FR-003）。
5. 计划日期是日历日，不随设备时区改变；`due_at` / `completed_at` 仍是绝对时刻，显示与回顾归集按当前时区换算（Assumptions）。

**索引**

- **新增** `tasks_plan_idx (plan_week, plan_day)`：日计划 `plan_week = ? AND plan_day = ?`、周计划 `plan_week = ?`、周回顾的分母 `plan_week = ?` 全部命中前缀。
- 回顾查询沿用既有 `tasks_active_idx (deleted_at, completed_at, due_at)`：条件 `deleted_at IS NULL AND completed_at >= ? AND completed_at < ?` 可用其前两列做范围扫描，**不新增索引**。
- 既有 `tasks_remind_idx`、`tasks_project_idx`、`tasks_one_open_instance_uq` 不变。

**校验规则**（`src/features/planning/validation.ts`，前后端共用；`tasks/validation.ts` 引用其中的计划字段 schema）

- `planDaySchema`：正则 `^\d{4}-\d{2}-\d{2}$` + 真实日历日校验（拒绝 `2026-02-30`、`2026-13-01`）。
- `planWeekSchema`：`planDaySchema` + `toWeekStart(value) === value`（拒绝非周一）。
- `planScopeSchema`：`z.enum(["day", "week", "none"])`；`day` 时必须给 `planDay`，`week` 时必须给 `planWeek`，`none` 时两者都不得给。
- `planQuerySchema`（URL）：`scope` 默认 `day`、`mode` 默认 `plan`、`date` 为合法日历日；非法值静默忽略按未设置处理，未知参数丢弃（FR-024，照 `listQuerySchema` 风格）。`date` 缺省由服务端在请求时按 `tz` 计算「今天」。
- `taskPlanSchema`（写）：由上面的字段拼装，并再次校验不变式 1；非法 uuid / 枚举统一 `formError: "请求无效"`。
- SQL 层 `CHECK (plan_day IS NULL OR plan_week IS NOT NULL)` 兜底；周一是周一、跨字段一致性由 Zod 保证（SQLite 无法表达 `toWeekStart`）。

### 状态变化（计划归属）

| 操作                                     | 写入结果                                                                                                 | 需求       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------- |
| 日视图新建任务                           | `planScope=day` + 当前所看 `date` → `plan_day=date`、`plan_week=周一`                                    | FR-008     |
| 周视图某天新建任务                       | 同上，日期为用户选的那一天                                                                               | FR-012     |
| 周视图「待安排」新建                     | `planScope=week` + 周一 → `plan_day=NULL`、`plan_week=周一`                                              | FR-011/012 |
| 既有 Composer 新建且设了截止时间         | 未显式给计划字段 → 从 `due_at` 的**当地日期**派生 `plan_day`/`plan_week`                                 | FR-004     |
| 既有 Composer 新建且显式清除计划         | `planScope=none` → 两列均为 `NULL`                                                                       | FR-004     |
| `setTaskPlan`：改到任一天（含跨周/跨年） | 重算 `plan_day` 与 `plan_week`；不改其它任何列                                                           | FR-009     |
| `setTaskPlan`：改到「待安排」/ 清除      | 分别为 `NULL/周一`、`NULL/NULL`                                                                          | FR-009/012 |
| `updateTask`（详情页）                   | 计划字段与 `resolveSchedule()` 的截止时间链路分别处理，互不触发                                          | FR-002/003 |
| `completeTask` / `uncompleteTask`        | **不动计划列**；回顾只由 `completed_at` 派生                                                             | FR-019/021 |
| `deleteTask` / `restoreTask`             | **不动计划列**；回收站过滤由 `deleted_at` 决定                                                           | FR-020     |
| `spawnNextInstance`（重复任务）          | 新实例 `plan_day=NULL`、`plan_week=NULL`（不继承，见 [R7](./research.md#r7-重复实例与既有写路径的兼容)） | FR-018     |

### 生命周期规则

- **回顾归集**（FR-015）：只认 `completed_at IS NOT NULL AND deleted_at IS NULL`；与 `plan_day` / `plan_week` / `due_at` 无关。因此「计划今天但明天才完成」的任务只出现在明天的回顾中，同时仍留在今天的日计划视图（US3 场景 2）。
- **撤销完成**：`uncompleteTask` 把 `completed_at` 置 `NULL`，任务从所有回顾视图移除；再次完成写入新的时刻，只计一次（FR-019）。
- **回收站**：软删除保留 `completed_at` 与计划列，但 `deleted_at IS NULL` 条件把它排除在回顾与统计之外；恢复后按保留的 `completed_at` 重新计入（FR-020）。
- **重复任务**：每个已完成实例按各自 `completed_at` 独立计入所在日；未来的未完成实例不出现在回顾（FR-018、Edge Case）。
- **子任务**：完成子任务不写 `completed_at`，不计入任何完成数；父任务完成计 1 条（FR-018）。
- **「待安排」不顺延**：跨周查看时，`plan_week` 保持用户设定的那一周，不自动改成当前周或下一周（FR-014）。

---

## 存量数据回填（FR-005）

| 迁移                           | 生成方式                                                                                         | 内容                                                                                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0004_*.sql`                   | `pnpm db:generate`                                                                               | `ALTER TABLE tasks ADD plan_day/plan_week` + `CREATE INDEX tasks_plan_idx`；已有行自动为 `NULL`                                                                                                    |
| `0005_*.sql`                   | `pnpm db:generate`（第二次，schema 重新加入 `check()`）                                          | SQLite 表重建以加入 `CHECK (plan_day IS NULL OR plan_week IS NOT NULL)`；此时旧表已有两列，`INSERT … SELECT` 不会引用不存在的列                                                                    |
| `0006_backfill_plan_dates.sql` | 手写（参照 `drizzle/0002_seed_preset_tags_and_backfill.sql`），登记 `drizzle/meta/_journal.json` | 对 `due_at IS NOT NULL AND plan_day IS NULL AND plan_week IS NULL` 的存量行，按 `APP_TIMEZONE` 把 `due_at` 换算为当地日期写入 `plan_day`，推出周一写入 `plan_week`；无截止时间的行保持 `NULL/NULL` |

- 回填是一次性、幂等的（`WHERE` 条件保证重复执行不会覆盖用户后续调整）。
- `src/test/db.ts` 的 `resetTestDb()` **不会重放回填语句**；集成测试要验证回填时必须自行构造 legacy 行，再执行 `0006` 的等价逻辑或直接断言迁移结果。
- 时区限制与备选方案见 [research.md R2](./research.md#r2-存量数据的回填)：迁移期拿不到 `tz` cookie，使用 `APP_TIMEZONE`（默认 `Asia/Shanghai`，UTC+8 无夏令时）；若用户浏览器时区不同，个别存量任务可能偏移一天，用户可用 FR-009 调整。

---

## 派生计算（纯函数，`src/features/planning/calendar.ts`）

| 函数                              | 输入 → 输出                           | 规则                                                                                                                                                                                                                                               |
| --------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `toWeekStart(day)`                | `YYYY-MM-DD` → 周一日期               | 周一至周日；用 `TZDate` 固定 `UTC` 做纯日历运算，跨年周返回上一年度的 12 月某日                                                                                                                                                                    |
| `formatLocalDay(instantMs, tz)`   | UTC 毫秒 → `YYYY-MM-DD`               | `TZDate` + 服务端时区，供完成时间归集                                                                                                                                                                                                              |
| `localDayRange(day, tz)`          | 日历日 → `{ start, end }`（UTC 毫秒） | `start` = 当地 00:00:00.000，`end` = 次日当地 00:00:00.000；半开区间 `[start, end)`，夏令时自动处理                                                                                                                                                |
| `weekBounds(monday, tz)`          | 周一 → `{ start, end, days[7] }`      | `start = localDayRange(monday).start`，`end = localDayRange(monday + 7 天).start`，`days` 为 7 个日历日字符串                                                                                                                                      |
| `groupByLocalDay(rows, tz, days)` | 完成记录 → `Map<day, rows[]>`         | 用 `formatLocalDay(completedAt, tz)` 分桶；空桶保留并显示 0                                                                                                                                                                                        |
| `reviewStats(...)`                | 周数据 → 统计数字                     | `completedTotal`（按完成时间落在本周的记录数）、`plannedTotal`（`plan_week = monday` 且未删除的任务数）、`plannedDone`（其中 `completed_at` 非空）、`percent = Math.round(plannedDone / plannedTotal * 100)`，`plannedTotal = 0` 时百分比为 `null` |

所有函数无副作用、可单测；**只有 `formatLocalDay` / `localDayRange` / `weekBounds` 使用用户时区**，日历日之间的加减固定用 `UTC` 避免偏移（[R4](./research.md#r4-本地自然日周边界与回顾统计)）。

---

## 读模型（返回给客户端的裁剪字段）

宪章 II：DAL 返回界面所需字段，不得返回原始数据库记录。以下类型在 `src/features/planning/queries.ts`（首行 `import "server-only"`）中定义并导出给组件。

| 读模型           | 字段                                                                                                                                                             | 用途                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `PlanTaskItem`   | 复用既有 `TaskListItem`（`id`、`title`、`displayStatus`、`dueLabel`、`priority`、`progress`、`completedAt`、标签等）+ `planDay`、`planWeek`、`completedAtLabel?` | 日/周计划清单、回顾清单复用 `TaskRow` |
| `DayPlanData`    | `{ day, weekdayLabel, tasks: PlanTaskItem[], total }`                                                                                                            | US1                                   |
| `WeekPlanData`   | `{ monday, sunday, rangeLabel, days: { day, weekdayLabel, tasks, total }[7], unassigned: PlanTaskItem[], unassignedTotal }`                                      | US2                                   |
| `DayReviewData`  | `{ day, weekdayLabel, tasks: PlanTaskItem[], completedTotal }`                                                                                                   | US3；`tasks` 按 `completed_at ASC`    |
| `WeekReviewData` | `{ monday, sunday, rangeLabel, days: { day, tasks, completedTotal }[7], completedTotal, plannedTotal, plannedDone, percent }`                                    | US4                                   |

- 所有查询条件都带 `deleted_at IS NULL`；回顾额外带 `completed_at IS NOT NULL`（FR-015/020）。
- 标签、子任务进度沿用 `tasks/queries.ts` 的 `enrich()` 批量补齐，不产生 N+1；截止时间文案沿用 `formatDue(..., await resolveTimeZone())`，保证服务端格式化、无水合不一致。
- 页面还可拿到 `view` 元信息（`scope`、`mode`、当前 `date`、上一/下一日期链接、四个视图切换链接），由 `plan-url.ts` 纯函数生成，不属于数据库读模型。
