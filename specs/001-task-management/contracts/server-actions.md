# 契约：Server Actions

**Feature**: [spec.md](../spec.md) | **Data model**: [data-model.md](../data-model.md)

Server Action 是本应用唯一的写接口（宪章“变更数据统一使用 Server Actions”）。每个 action 必须：

1. 用 `src/features/<feature>/validation.ts` 中的 Zod schema 校验**全部**输入后才访问数据库（宪章 II）。
2. 写入成功后调用 `revalidatePath("/", "layout")`，并用 `after(purgeExpiredTrash)` 做回收站清理（research R5/R8）。
3. 不向客户端返回原始数据库记录。
4. 保留 `// TODO(auth)` 注释位置：本期无鉴权（澄清 Q1），接入公网前必须在每个 action 内校验会话与资源归属。

## 通用返回类型

```ts
type FormState<V> = {
  ok?: true;
  values?: Partial<V>; // 校验失败时回填用户输入（FR-008）
  fieldErrors?: Partial<Record<keyof V, string[]>>;
  formError?: string; // 非字段错误，如“任务不存在”
  warning?: string; // 如“截止时间早于当前时间”
  needsConfirm?: { kind: ConfirmKind; count?: number }; // 需二次确认（research R2）
};
type ConfirmKind =
  | "purge-task"
  | "complete-with-open-subtasks"
  | "delete-tag"
  | "delete-project"
  | "recurring-scope";
```

- **表单型 action**：签名 `(prev: FormState<V>, formData: FormData) => Promise<FormState<V>>`，供 `useActionState` 使用。
- **按钮型 action**：需要向界面返回结果的（`completeTask`、`deleteTask`、`purgeTask` 等）签名为 `(prev: FormState, formData) => Promise<FormState>`，供 `useActionState` 使用，任务 id 通过隐藏字段 `id` 传入——**不得**与 `.bind` 一起用于 `useActionState`（水合前提交会导致服务端渲染死循环，见 research R2）；不需要返回结果的（`uncompleteTask`、`restoreTask` 等）签名为 `(id: string) => Promise<void>`，通过 `.bind(null, id)` 绑定。
- `createTask` 的返回值额外带 `requestId`：成功时为下一次提交用的新 id，失败时沿用本次的 id（客户端在非安全上下文中无法使用 `crypto.randomUUID()`，因此 id 一律由服务端生成）。
- id 一律用 `z.uuid()` 校验；不存在或已在回收站（非恢复类操作）→ `formError: "任务不存在或已被删除"`。

---

## tasks（`src/features/tasks/actions.ts`）

| Action              | 输入（FormData 字段）                                                                                                                                                                                                         | 行为                                                                                                                                                                                                                                                                                                   | 返回        | 需求                           |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ------------------------------ |
| `createTask`        | `requestId`(uuid)、`title`、`notes?`、`priority?`、`dueText?` 或 `dueAt?`(ISO)、`dueHasTime?`、`remindOffsetMin?`、`recurrence?`(`daily\|weekly\|monthly`)、`weekdays?`(多值 0–6)、`monthDay?`、`tagIds?`(多值)、`projectId?` | `requestId` 作为新任务 id；主键冲突视为重复提交 → 返回 `ok`。`dueText` 由 `parseDueText` 在服务端按 `tz` cookie 解析；解析失败 → `fieldErrors.dueText`。`dueHasTime = false` 时提供了提醒 → `fieldErrors.remindOffsetMin: ["只设日期的任务不能设置提醒"]`；截止时间早于当前时间 → 保存并返回 `warning` | `FormState` | FR-001, 013, 018–021, 024, 033 |
| `updateTask`        | `id` + 与 `createTask` 相同的可编辑字段 + `scope?`(`this\|future`，重复任务修改截止时间时必填)                                                                                                                                | 重复任务修改截止时间但缺 `scope` → `needsConfirm: recurring-scope`；`future` 时按新截止日期更新规则（data-model「编辑范围」）；只改规则本身不需要 `scope`，直接更新规则；截止时间被清除或改为只设日期时清空提醒；`due_at` / 偏移量变化时重算 `remind_at` 并清空 `reminder_seen_at`                     | `FormState` | FR-002, 020, 027               |
| `setWorkflowStatus` | `id`(bind)、`status`(`todo\|in_progress`)                                                                                                                                                                                     | 只修改 `workflow_status`；已完成任务拒绝                                                                                                                                                                                                                                                               | `void`      | FR-015                         |
| `completeTask`      | `id`（隐藏字段）、`confirm?`(`"1"`)                                                                                                                                                                                           | 有未完成子任务且无 `confirm` → `needsConfirm`；否则同事务完成任务 + 全部子任务、清 `remind_at`；重复任务生成下一次实例                                                                                                                                                                                 | `FormState` | FR-003, 023, 025, 028, 032     |
| `uncompleteTask`    | `id`(bind)                                                                                                                                                                                                                    | `completed_at = NULL`；重复任务按 research R6-4 回收自动生成的实例                                                                                                                                                                                                                                     | `void`      | FR-004                         |
| `deleteTask`        | `id`（隐藏字段）、`scope?`(`this\|stop`)、`nojs?`、`from?`(`detail`)                                                                                                                                                          | 重复任务缺 `scope` → `needsConfirm: recurring-scope`；`this` → 软删除并以当前时刻生成下一次实例；`stop` → 软删除并停止规则。无 JS（表单带 `nojs=1`）或从详情页删除（`from=detail`）时 `redirect("/?undo=<id>")`                                                                                        | `FormState` | FR-005, 027                    |
| `restoreTask`       | `id`(bind)                                                                                                                                                                                                                    | `deleted_at = NULL`；与重复规则冲突时转为普通任务（data-model）                                                                                                                                                                                                                                        | `void`      | FR-006                         |
| `purgeTask`         | `id`（隐藏字段）、`confirm?`(`"1"`)                                                                                                                                                                                           | 缺 `confirm` → `needsConfirm: purge-task`（无 JS 时同样经确认区确认）；确认后物理删除回收站中的任务                                                                                                                                                                                                    | `FormState` | 场景 US1-8                     |
| `markRemindersSeen` | `ids: string[]`（≤50，均为 uuid；客户端直接调用）                                                                                                                                                                             | 设置 `reminder_seen_at = now`                                                                                                                                                                                                                                                                          | `void`      | FR-022                         |

## subtasks（`src/features/tasks/actions.ts`，与任务同属一个 feature）

| Action           | 输入                                | 行为                                                                 | 需求        |
| ---------------- | ----------------------------------- | -------------------------------------------------------------------- | ----------- |
| `addSubtask`     | `taskId`（隐藏字段）、`title`       | 追加到末尾；超过 100 个 → `formError`                                | FR-029      |
| `updateSubtask`  | `id`（隐藏字段）、`title`           | 修改标题                                                             | FR-029      |
| `setSubtaskDone` | `id`(bind)、`done`(`"1"\|"0"`)      | 设为指定的完成状态（幂等：重复提交不会把状态切回去，FR-033）         | FR-029, 030 |
| `deleteSubtask`  | `id`(bind)                          | 物理删除（随父任务的恢复不受影响：只删本条）                         | FR-029      |
| `moveSubtask`    | `id`(bind)、`direction`(`up\|down`) | 与相邻项交换 position；用上移/下移按钮而非拖拽，保证键盘与无 JS 可用 | FR-029, 034 |

## tags（`src/features/tags/actions.ts`）

| Action      | 输入                         | 行为                                                                                                    | 需求   |
| ----------- | ---------------------------- | ------------------------------------------------------------------------------------------------------- | ------ |
| `createTag` | `name`(1–20)                 | 同名（不区分大小写）→ `fieldErrors.name: "标签已存在"`                                                  | FR-009 |
| `renameTag` | `id`（隐藏字段）、`name`     | 同上                                                                                                    | FR-009 |
| `deleteTag` | `id`（隐藏字段）、`confirm?` | 关联任务数 > 0 且无 `confirm` → `needsConfirm: { kind: "delete-tag", count }`；确认后删除，关联级联移除 | FR-012 |

## projects（`src/features/projects/actions.ts`）

| Action               | 输入                               | 行为                                     | 需求   |
| -------------------- | ---------------------------------- | ---------------------------------------- | ------ |
| `createProject`      | `name`(1–50)                       | 同名 → 字段错误                          | FR-011 |
| `renameProject`      | `id`（隐藏字段）、`name`           |                                          | FR-011 |
| `setProjectArchived` | `id`(bind)、`archived`(`"1"\|"0"`) | 设置/清空 `archived_at`                  | FR-011 |
| `deleteProject`      | `id`（隐藏字段）、`confirm?`       | 同 `deleteTag`，任务的 `project_id` 置空 | FR-012 |

## 共享输入规则（validation.ts）

- 所有文本字段先 `trim()`；空字符串的可选字段视为未设置。
- 多值字段（`tagIds`、`weekdays`）从 `formData.getAll()` 读取，去重后校验。
- `dueText` 与 `dueAt` 同时提供时以 `dueAt` 为准（客户端已确认预览）；都为空 = 清除截止时间（同时清除提醒与重复规则）。
- 枚举值非法、uuid 非法 → 统一 `formError: "请求无效"`，不暴露内部信息。
- 截止时间与提醒的字段（见 `validation.ts`）：`dueAt`（有 JS 时客户端提交已确认的 ISO 时刻，`"none"` 表示清除）、`dueHasTime`（`"1"|"0"`）、`dueText`（中文相对时间）、`dueLocal`（`datetime-local` 值，按用户时区解析）；优先级 `dueAt` > `dueText` > `dueLocal`，都为空 = 清除截止时间。提醒为 `remindOffsetMin`（提前分钟数，或 `"custom"` 配合 `remindAt` / `remindLocal`）。重复规则为 `recurrence`（`daily|weekly|monthly`）、`weekdays`（多值 0–6）、`monthDay`（1–31）。
- “(bind)”表示通过 `.bind(null, id)` 绑定，只用于普通表单 action；“（隐藏字段）”表示通过隐藏字段提交，用于 `useActionState`（两者不能混用，见 research R2）。
