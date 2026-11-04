# 契约：Server Actions（计划与回顾增补）

**Feature**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md) | **Data model**: [data-model.md](../data-model.md)

本契约**增补** [001 server-actions.md](../../001-task-management/contracts/server-actions.md)：既有 action 的行为、返回类型与命名规则全部不变。E2E 用 `getByRole` + 可访问名称选择元素，因此表单字段与按钮文案也是对外接口。

Server Action 仍是本应用唯一的写接口。每个 action 必须：

1. 用 `src/features/<feature>/validation.ts` 中的 Zod schema 校验**全部**输入后才访问数据库（宪章 II）；计划字段的 schema 定义在 `src/features/planning/validation.ts`，由 `tasks/validation.ts` 引用。
2. 写入成功后调用既有的 `done()`：`revalidatePath("/", "layout")` + `after(purgeExpiredTrash)`。根 layout 级失效覆盖新增 `/plan` 路由，是 FR-021「清单与统计立即更新、无需手动刷新」的唯一机制；**不引入 `revalidateTag` / `updateTag` / `"use cache"`**（[research.md R6](../research.md#r6-缓存suspense-与写操作刷新)）。
3. 不向客户端返回原始数据库记录；读模型裁剪见 [data-model.md](../data-model.md#读模型返回给客户端的裁剪字段)。
4. 保留 `// TODO(auth)` 注释位置：本期单用户无鉴权，接入公网前须在每个 action 内校验会话与资源归属。
5. 表单型 action 用 `useActionState(serverAction, {})` + `<form action>`，id 走**隐藏字段**；**不得**与 `.bind` 混用（001 research R2 的实测死循环）；按钮型 void action 才用 `.bind(null, id)`。

**通用返回类型**沿用 `src/lib/form.ts` 的 `FormState<V>`（`ok` / `values` / `fieldErrors` / `formError` / `warning` / `needsConfirm`），`createTask` 仍额外返回 `requestId`（主键冲突视为重复提交，返回 `ok`）。

---

## tasks：既有 action 的扩展（`src/features/tasks/actions.ts`）

| Action       | 新增输入（FormData 字段）                                                            | 新增行为                                                                                      | 需求                   |
| ------------ | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ---------------------- |
| `createTask` | `planScope?`(`day`\|`week`\|`none`)、`planDay?`(`YYYY-MM-DD`)、`planWeek?`(周一日期) | 见下方「计划字段的写入语义」；插入时写入 `plan_day` / `plan_week`                             | FR-004、FR-008、FR-012 |
| `updateTask` | 同上                                                                                 | 计划字段**缺省表示不修改**；与 `resolveSchedule()` 的截止时间链路分别处理，互不触发（FR-003） | FR-002、FR-003、FR-009 |

### 计划字段的写入语义

| `planScope`                  | 其它字段                      | `createTask` 结果                                                                                                          | `updateTask` 结果     |
| ---------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| 未提供（且未显式给计划字段） | —                             | **有 `due_at`**：按 `tz` 把 `due_at` 换算成当地日历日派生 `plan_day` + `plan_week`；**无 `due_at`**：两列 `NULL`（FR-004） | **保持原值不变**      |
| `day`                        | `planDay` 必填                | `plan_day=planDay`，`plan_week=toWeekStart(planDay)`                                                                       | 同左                  |
| `week`                       | `planWeek` 必填且必须是周一   | `plan_day=NULL`，`plan_week=planWeek`                                                                                      | 同左                  |
| `none`                       | 不得带 `planDay` / `planWeek` | 两列 `NULL`（用户显式清除，FR-004）                                                                                        | 两列 `NULL`（FR-009） |
| 任意                         | 组合非法                      | `fieldErrors` 或 `formError: "请求无效"`，**不写库**                                                                       | 同左                  |

- `plan_week` **不接受客户端直接传与 `plan_day` 组合**：只能由 `planScope=day` + `planDay` 推导，或 `planScope=week` + `planWeek` 指定。服务端用 `toWeekStart()` 重算，保证 [data-model.md](../data-model.md#tasks新增字段) 的不变式 1。
- 不接受「`plan_day` 非空但 `plan_week` 为空」；`planWeekSchema` 拒绝非周一日期。
- **计划字段不得触发** `remind_at` 重算、`reminder_seen_at` 清空、重复规则 `scope` 确认或 `shiftedRule`；这些仍只由 `due_at` / `remindOffsetMin` / 重复规则的变化触发（FR-003）。
- `createTask` 的 `requestId` 幂等、`dueText` 服务端解析、截止时间过去的 `warning`、空白标题校验与输入回填全部保持既有行为（US1 场景 3、FR-008、FR-026）。

### 既有 action 在计划/回顾视图中的复用

| Action              | 用法                                                                  | 注意                                                                                  |
| ------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `completeTask`      | `PlanTaskRow` 内隐藏 `id` 的 `useActionState` 表单                    | 有未完成子任务仍返回 `needsConfirm`；完成后 `done()` 刷新，回顾总数即时变化（FR-021） |
| `uncompleteTask`    | `.bind(null, id)` 的 void 表单                                        | 清空 `completed_at`，任务从回顾移除（FR-019）                                         |
| `deleteTask`        | 隐藏 `id`；**不要传 `from=detail` / `nojs=1`**，避免跳转到 `/?undo=…` | 软删除后回顾不计入；恢复后重新计入（FR-020）                                          |
| `restoreTask`       | 仅在回收站页使用                                                      | 保留 `completed_at` 与计划列                                                          |
| `markRemindersSeen` | 不变                                                                  | **不要**给它加 `done()`（001 既定：避免提醒弹出时整页重渲染）                         |

`spawnNextInstance` 生成重复任务新实例时显式把 `plan_day` / `plan_week` 置 `NULL`（[research.md R7](../research.md#r7-重复实例与既有写路径的兼容)）；`tasks_one_open_instance_uq` 部分唯一索引与 `generatedFromTaskId` 回收逻辑不变。

---

## planning：新增 action（`src/features/planning/actions.ts`）

| Action        | 输入（FormData 字段）                                                                                                                         | 行为                                                                                                                                                                                        | 返回                        | 需求                           |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------ |
| `setTaskPlan` | `id`(uuid，隐藏字段)、`planScope`(`day`\|`week`\|`none`)、`planDay?`、`planWeek?`、`returnDate?`(当前视图的 `date`，仅用于无 JS 时保持上下文) | `taskPlanSchema` 全量校验 → 确认任务存在且 `deleted_at IS NULL` → 按上表只更新 `plan_day` / `plan_week` 两列（含 `updated_at`） → `done()`。**不改** `due_at`、提醒、分类、子任务、重复规则 | `FormState<PlanFormValues>` | FR-009、FR-012、FR-014、FR-021 |

- `PlanFormValues = { planScope, planDay?, planWeek?, returnDate? }`；校验失败返回 `values` 与 `fieldErrors`，界面用 `role="alert"` 展示并保留已选值。
- **表单传输字段 `planChoice`**：UI 用单个 `<select>`（无 JS 可用）承载「无计划 / 本周待安排 / 周X M月D日」三类选项，取值为 `none` / `week:<周一>` / `day:<日期>`；Server Action 先把它展开成上表的 `planScope` / `planDay` / `planWeek` 再经 `taskPlanSchema` 校验。同样的展开逻辑也用于 `createTask` / `updateTask` 的详情表单，因此直接提交契约里三个字段的程序化调用仍然有效。
- 任务不存在或已在回收站 → `formError: "任务不存在或已被删除"`；非法 uuid / 枚举 → `formError: "请求无效"`。
- `returnDate` 只用于无 JS 时把用户带回原视图上下文；因为 action 不 `redirect()`，正常情况下浏览器仍停留在原 URL，该字段仅作兜底，不参与业务校验之外的逻辑。
- **`setTaskPlan` 不做自动顺延**：把「待安排」任务改到别的周必须显式传新的 `planWeek`（FR-014）。

---

## 共享输入规则

- 所有文本字段先 `trim()`；空字符串的可选字段视为未设置；`planDay` / `planWeek` 按 `YYYY-MM-DD` 精确匹配，不做宽松解析。
- 多值字段沿用 `formData.getAll()` + 去重（本功能无新增多值字段）。
- 日期与「今天」的计算统一在服务端：`await connection()` → `Date.now()` → `resolveTimeZone()`（`tz` cookie，缺失回退 `APP_TIMEZONE`）；客户端 `browserTimeZone()` 只用于预览，不作为写入依据。
- 隐藏字段 `planScope` / `planDay` / `planWeek` 由 `Composer` 的可选 `plan` prop 注入，使用 `defaultValue` 的非受控输入，保证水合前提交也带上完整值。
- 断网与提交途中断网沿用 `useOfflineGuard()` + `useFormDraft()`：明确提示「网络不可用，未保存」，保留输入，不自动重试（FR-026）。
- 所有写操作失败时不改变 URL、不跳转，用户仍在当前日／周视图。
