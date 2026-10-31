# 数据模型：任务管理核心

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Research**: [research.md](./research.md)

所有时间字段均为 UTC 毫秒时间戳（Drizzle `integer(..., { mode: "timestamp_ms" })`），显示时按用户时区换算（见 research R3）。
所有主键为 UUID 字符串。表名、列名使用 snake_case，TypeScript 字段使用 camelCase。

## 关系总览

```text
projects 1 ──── * tasks * ──── * tags           (经 task_tags)
                   │ 1
                   ├──── * subtasks
                   │ *
recurrence_rules 1 ┘                            (tasks.recurrence_rule_id)
tasks.generated_from_task_id ──> tasks.id       (重复任务的上一实例)
```

---

## tasks（任务）

| 字段                   | 类型      | 约束 / 默认值                                         | 说明                                                                                                                  |
| ---------------------- | --------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| id                     | text      | PK，`crypto.randomUUID()`                             |                                                                                                                       |
| title                  | text      | NOT NULL，1–200 字符（trim 后）                       | FR-001                                                                                                                |
| notes                  | text      | NOT NULL，默认 `''`，≤5000 字符                       | FR-001                                                                                                                |
| priority               | text enum | NOT NULL，`'high' \| 'medium' \| 'low'`，默认 `'low'` | FR-013                                                                                                                |
| workflow_status        | text enum | NOT NULL，`'todo' \| 'in_progress'`，默认 `'todo'`    | 用户手动切换的状态（FR-015）；不含“已完成/已延期”                                                                     |
| completed_at           | timestamp | 可空                                                  | 非空即“已完成”（FR-003）；撤销完成时置空，`workflow_status` 不变 → 自然回到完成前状态（FR-004）                       |
| due_at                 | timestamp | 可空                                                  | 截止的绝对时刻（FR-018/019）                                                                                          |
| due_has_time           | boolean   | NOT NULL，默认 `true`                                 | `false` 表示只设了日期；此时 `due_at` = 当地该日 23:59:59.999，且 `remind_offset_min`、`remind_at` 必须为空（FR-021） |
| remind_offset_min      | integer   | 可空，≥0                                              | 提前提醒分钟数（0 = 准时）；自定义提醒时刻也换算为偏移量存储，便于重复任务继承（FR-021/025）                          |
| remind_at              | timestamp | 可空                                                  | 冗余存储 `due_at - offset`，用于查询到期提醒；`due_at` 或偏移量变化时重算                                             |
| reminder_seen_at       | timestamp | 可空                                                  | 提醒已在应用内显示的时刻；非空后不再弹出（FR-022）                                                                    |
| project_id             | text      | 可空，FK → projects.id，`ON DELETE SET NULL`          | FR-011/012                                                                                                            |
| recurrence_rule_id     | text      | 可空，FK → recurrence_rules.id，`ON DELETE SET NULL`  | FR-024                                                                                                                |
| generated_from_task_id | text      | 可空，FK → tasks.id，`ON DELETE SET NULL`             | 由哪个实例完成后生成；用于“撤销完成”时回收自动生成的实例（research R6）                                               |
| deleted_at             | timestamp | 可空                                                  | 非空即在回收站（FR-005）                                                                                              |
| created_at             | timestamp | NOT NULL，默认 now                                    |                                                                                                                       |
| updated_at             | timestamp | NOT NULL，默认 now，更新时自动刷新                    |                                                                                                                       |

**索引**

- `tasks_active_idx (deleted_at, completed_at, due_at)`：主列表与筛选。
- `tasks_remind_idx (remind_at)`：提醒查询。
- `tasks_project_idx (project_id)`。
- `tasks_one_open_instance_uq`：**部分唯一索引** `UNIQUE (recurrence_rule_id) WHERE recurrence_rule_id IS NOT NULL AND completed_at IS NULL AND deleted_at IS NULL` —— 在数据库层保证 FR-028“同一重复任务最多一个未完成实例”。

**派生字段：显示状态 `displayStatus`**（纯函数 `deriveDisplayStatus(task, now)`，不入库）

```text
completed_at != null                → 'done'      已完成
due_at != null && due_at < now     → 'overdue'   已延期（FR-020）
否则                                → workflow_status ('todo' | 'in_progress')
```

四种显示状态互斥，状态筛选（FR-016）按显示状态匹配：选“待办”不包含已延期的待办任务。

**派生字段：进度 `progress`**（FR-030）：`{ done, total, percent: Math.round(done / total * 100) }`；`total = 0` 时为 `null`，界面不显示进度。

**校验规则**（`src/features/tasks/validation.ts`，前后端共用）

- `title`：trim 后 1–200 字符。`notes`：≤5000 字符。
- `priority`、`workflowStatus`：枚举。
- `remindOffsetMin`：0–525600（≤365 天）整数；设置了提醒但没有 `due_at`，或 `dueHasTime = false` → 校验失败（FR-021：只有设了具体时刻的截止时间才能设提醒）。
- 截止时间被清除或改为只设日期：同时清空 `remind_offset_min`、`remind_at`、`reminder_seen_at`（FR-021）。
- 设置了重复规则但没有 `due_at` → 校验失败（FR-024）。
- `due_at` 在过去：允许，但表单返回 `warning`，由界面提示（Edge Case“截止时间设在过去”）。

### 状态变化

```text
                 set status                   complete
   ┌────────┐ ─────────────> ┌─────────────┐ ──────────> ┌────────┐
   │  todo  │ <───────────── │ in_progress │             │  done  │
   └────────┘                └─────────────┘ <────────── └────────┘
       │  (due_at < now)          │            uncomplete（回到原 workflow_status）
       ▼                          ▼
   显示为 overdue（派生，改截止时间或完成后自动解除）

   任意状态 ── delete ──> 回收站(deleted_at) ── restore ──> 原状态
                               └── purge / 超过 30 天 ──> 物理删除（连同 subtasks、task_tags）
```

### 生命周期规则

- **完成**（FR-003/032）：若有未完成子任务且请求未带 `confirm`，返回 `{ needsConfirm: n }`；确认后同一事务内将所有子任务 `completed_at` 设为同一时刻。完成时清除未触发的提醒（`remind_at` 置空，FR-023）。
- **完成重复任务实例**（FR-025）：同一事务内：标记完成 → 用 `nextOccurrence(rule, completedAt)` 计算下一次 `due_at` → 插入新实例（复制 title、notes、priority、workflow_status=`todo`、project、tags、remind_offset_min、子任务结构并全部未完成，`generated_from_task_id` = 本实例）。
- **撤销完成重复任务实例**：若存在 `generated_from_task_id = 本实例` 且未完成、未删除的实例 → 物理删除该自动生成实例，再撤销本实例完成；若自动生成实例已被完成 → 本实例撤销完成后 `recurrence_rule_id` 置空（变为普通任务），以满足部分唯一索引。
- **删除**（FR-005）：设置 `deleted_at`。重复任务按用户选择：
  - “仅删除本次”：删除本实例，并以删除时刻为起点生成下一次实例（与 FR-025 同一规则）。
  - “停止重复”：删除本实例，并设置 `recurrence_rules.stopped_at`。
- **恢复**（FR-006）：`deleted_at` 置空。若其重复规则已存在另一个未完成实例，或规则已停止 → 恢复的任务 `recurrence_rule_id` 置空（作为普通任务恢复）。
- **彻底删除 / 过期清理**（FR-007）：物理删除 `deleted_at < now - 30 天` 的任务；`subtasks`、`task_tags` 通过 `ON DELETE CASCADE` 一并删除。所有查询额外过滤掉超过 30 天的回收站记录，因此清理时机不影响正确性（research R8）。

---

## subtasks（子任务）

| 字段         | 类型      | 约束 / 默认值                                | 说明                                               |
| ------------ | --------- | -------------------------------------------- | -------------------------------------------------- |
| id           | text      | PK                                           |                                                    |
| task_id      | text      | NOT NULL，FK → tasks.id，`ON DELETE CASCADE` | 只能挂在任务上，不能嵌套（FR-029）                 |
| title        | text      | NOT NULL，1–200 字符                         |                                                    |
| completed_at | timestamp | 可空                                         |                                                    |
| position     | integer   | NOT NULL                                     | 排序，从 0 开始；重排时整体重写该任务下的 position |
| created_at   | timestamp | NOT NULL，默认 now                           |                                                    |

**索引**：`subtasks_task_idx (task_id, position)`。
**规则**：子任务随父任务软删除/恢复（父任务 `deleted_at` 即代表子任务不可见，无需在子任务上单独标记）。单个任务最多 100 个子任务（防滥用上限）。

---

## tags（标签）

| 字段       | 类型      | 约束 / 默认值                                | 说明                                               |
| ---------- | --------- | -------------------------------------------- | -------------------------------------------------- |
| id         | text      | PK                                           |                                                    |
| name       | text      | NOT NULL，1–20 字符，`UNIQUE COLLATE NOCASE` | FR-009 名称不重复                                  |
| is_preset  | boolean   | NOT NULL，默认 `false`                       | 预置标签标记，仅用于展示；与自定义标签同等可改可删 |
| created_at | timestamp | NOT NULL，默认 now                           |                                                    |

**种子数据**：迁移中插入“工作”“生活”“学习”（`is_preset = true`），只执行一次；用户删除后不会再出现（research R9）。

## task_tags（任务-标签关联）

| 字段    | 类型 | 约束                               |
| ------- | ---- | ---------------------------------- |
| task_id | text | FK → tasks.id，`ON DELETE CASCADE` |
| tag_id  | text | FK → tags.id，`ON DELETE CASCADE`  |

主键 `(task_id, tag_id)`；索引 `task_tags_tag_idx (tag_id)`。删除标签时关联自动消失，任务保留（FR-012）。单个任务最多 10 个标签。

---

## projects（项目）

| 字段        | 类型      | 约束 / 默认值                                | 说明        |
| ----------- | --------- | -------------------------------------------- | ----------- |
| id          | text      | PK                                           |             |
| name        | text      | NOT NULL，1–50 字符，`UNIQUE COLLATE NOCASE` |             |
| archived_at | timestamp | 可空                                         | FR-011 归档 |
| created_at  | timestamp | NOT NULL，默认 now                           |             |

**规则**

- 删除项目：`tasks.project_id` 经 `ON DELETE SET NULL` 自动解除，任务保留（FR-012）。
- 归档项目：其任务不在“全部任务”与其他筛选结果中出现，只能在该项目视图中查看；侧栏的项目列表把归档项目收在“已归档”分组（澄清遗留项，见 research R11）。
- 项目完成数量（US2 场景 3）：`count(completed_at not null) / count(*)`，只统计未删除任务。

---

## recurrence_rules（重复规则）

| 字段       | 类型      | 约束 / 默认值                                | 说明                                                     |
| ---------- | --------- | -------------------------------------------- | -------------------------------------------------------- |
| id         | text      | PK                                           |                                                          |
| frequency  | text enum | NOT NULL，`'daily' \| 'weekly' \| 'monthly'` | FR-024                                                   |
| weekdays   | integer   | 可空；位掩码，bit0=周日 … bit6=周六          | `weekly` 时必填且非 0                                    |
| month_day  | integer   | 可空，1–31                                   | `monthly` 时必填；不存在的日期落在当月最后一天（FR-026） |
| timezone   | text      | NOT NULL，IANA 时区名                        | 创建规则时的用户时区，用于计算下一次的日期与钟点         |
| stopped_at | timestamp | 可空                                         | “停止重复”后非空，不再生成新实例                         |
| created_at | timestamp | NOT NULL，默认 now                           |                                                          |

**下一次截止时间**（纯函数 `nextOccurrence(rule, from, dueHasTime)`，FR-025，单元测试覆盖）：

1. 将 `from`（完成或删除时刻）换算到 `rule.timezone` 的本地日期时间。
2. 从**次日**起逐日查找第一个匹配规则的日期：`daily` → 次日；`weekly` → 下一个落在 `weekdays` 中的日期；`monthly` → 下一个月份中的 `month_day`（不存在则取该月最后一天；若本月该日还在 `from` 之后，取本月）。
3. 钟点取 `from` 的本地钟点（精确到分钟）；`dueHasTime = false` 时取当日 23:59:59.999。
4. 换算回 UTC 时间戳。

**编辑范围**（FR-027，research R6）：

- 只有**修改当前实例的截止时间**时才询问范围：
  - “仅本次”：只修改当前实例的 `due_at`（并按提前量重算 `remind_at`），规则不变。
  - “本次及以后”：修改当前实例的 `due_at`，并按新截止日期（在 `rule.timezone` 中的本地日期）更新规则：`weekly` → 在 `weekdays` 中清除原截止日的星期位、置上新截止日的星期位；`monthly` → `month_day` = 新截止日的日号；`daily` → 规则不变。
- **修改规则本身**（频率、星期、日期）不询问范围，直接更新 `recurrence_rules`，当前实例的 `due_at` 不变，新规则从当前实例完成时起生效。
- 只修改提醒提前量不询问范围（下一次实例从当前实例复制提前量，自然延续）。
- 标题、备注、标签等内容的修改总是作用于当前实例，并由于下一次实例从当前实例复制而自然延续。

---

## 读模型（返回给客户端的裁剪字段）

宪章 II 要求返回给客户端的数据裁剪为界面所需字段：

- **TaskListItem**：`id, title, priority, displayStatus, dueAt, dueHasTime, isRecurring, projectName, tags[{id,name}], progress, completedAt`
- **TaskDetail**：TaskListItem + `notes, workflowStatus, remindOffsetMin, recurrence{frequency, weekdays, monthDay}, subtasks[{id,title,done,position}], projectId`
- **TrashItem**：`id, title, deletedAt, purgeAt`
- **DueReminder**：`taskId, title, dueAt, dueHasTime, remindAt`
