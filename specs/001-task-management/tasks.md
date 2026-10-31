---
description: "任务管理核心（增删改查、分类、截止提醒、子任务）的实现任务清单"
---

# Tasks: 任务管理核心（增删改查、分类、截止提醒、子任务）

**Input**: Design documents from `/specs/001-task-management/`

**Prerequisites**: plan.md、spec.md、research.md、data-model.md、contracts/（server-actions.md、routes.md、ui-shell.md）、quickstart.md

**Tests**: 包含测试任务。宪章原则 III 要求校验规则与纯逻辑必须有 Vitest 单测、每个用户故事主流程必须有三视口 Playwright E2E；research R13 规定了测试范围。每个故事中的测试任务先写，并确认在实现前失败。

**Organization**: 任务按用户故事分组，每个故事可独立实现和验收。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行（不同文件，且不依赖未完成的任务）
- **[Story]**: 所属用户故事（US1–US5）
- 描述中均给出确切的文件路径

## Path Conventions

单一 Next.js 全栈项目（见 plan.md「Project Structure」）：`src/app/` 路由、`src/components/` 组件、`src/features/<feature>/` 业务逻辑、`src/db/` schema、`drizzle/` 迁移、`e2e/` Playwright、单测与集成测试与源文件同目录（`*.test.ts` / `*.integration.test.ts`）。

## 通用实现约定（每个任务都适用）

- 动手写 Next.js 相关代码前，先读 `node_modules/next/dist/docs/01-app/` 中对应指南（AGENTS.md 要求）；research.md 各条已注明文档路径。
- 所有 Server Action 遵循 [contracts/server-actions.md](./contracts/server-actions.md)：Zod 校验全部输入 → 写库 → `revalidatePath("/", "layout")` → `after(purgeExpiredTrash)`；保留 `// TODO(auth)` 注释；不返回原始数据库记录；非法枚举 / uuid 统一返回 `formError: "请求无效"`。
- 所有未缓存的数据读取（含 `searchParams`、`params`、`cookies()`）放在 `<Suspense>` 内并提供占位；需要“当前时间”的 DAL 函数先 `await connection()`。不使用 `export const dynamic/runtime` 段配置。
- 触控目标 `min-h-11` / `size-11`，输入框 `text-base`，颜色只用 `globals.css` 语义变量，交互不依赖 hover。可访问名称以 [contracts/ui-shell.md](./contracts/ui-shell.md) 为准，E2E 用 `getByRole` + 可访问名称定位。

---

## Phase 1: Setup（共享基础设施）

**Purpose**: 新依赖与测试基础设施

- [x] T001 安装运行时依赖 `pnpm add date-fns@^4.4 @date-fns/tz@^1.5`，更新 `package.json` 与 `pnpm-lock.yaml`（plan「Complexity Tracking」已说明理由）
- [x] T002 [P] 在 `vitest.config.mts` 的 `resolve.alias` 中把 `server-only` 指向新建的空模块 `src/test/server-only.ts`（`export {}`），使 DAL 与 action 可在 Vitest 中导入；确认 `include` 仍覆盖 `src/**/*.test.{ts,tsx}`（`*.integration.test.ts` 已被匹配）；安装 `pnpm add -D happy-dom`，供需要 DOM 的单测在文件顶部用 `// @vitest-environment happy-dom` 按文件启用（默认环境仍为 `node`）
- [x] T003 [P] 新建 `src/test/db.ts`：导出 `createTestDb()`，在 `os.tmpdir()` 下创建临时 libSQL 文件，执行 `PRAGMA foreign_keys = ON`，用 `drizzle-orm/libsql/migrator` 的 `migrate(db, { migrationsFolder: "drizzle" })` 跑全部迁移，返回 `{ db, cleanup }`；文件顶部注释说明集成测试的使用方式：`vi.mock("@/db", async () => ({ db: (await createTestDb()).db }))`
- [x] T004 [P] 新建 `src/test/next-mocks.ts`：集中提供 `vi.mock` 工厂——`next/cache` 的 `revalidatePath` 为空函数；`next/server` 的 `after` 立即执行回调；`next/headers` 的 `cookies()` 返回可由测试设置的 `tz` 值；`next/navigation` 的 `redirect` 抛出可断言的错误
- [x] T005 [P] 新建 `e2e/helpers.ts`：`uniqueTitle(testInfo, prefix)`、`createTask(page, title)`（经 Composer 的 textbox “任务标题” + button “添加任务”）、`expectNoHorizontalOverflow(page)`、`expectMinTouchTarget(locator, 44)`

---

## Phase 2: Foundational（阻塞所有用户故事）

**Purpose**: 完整数据模型与迁移、纯逻辑模块、ChatGPT 风格外壳

**⚠️ CRITICAL**: 本阶段完成前不得开始任何用户故事

### 环境与数据模型

- [x] T006 在 `src/lib/env.ts` 新增 `APP_TIMEZONE: z.string().default("Asia/Shanghai")`，并用 `Intl.supportedValuesOf("timeZone").includes(v)` refine 校验；在 `.env.example` 中补充 `APP_TIMEZONE=Asia/Shanghai` 及说明（research R3）
- [x] T007 在 `src/db/schema.ts` 新增三张独立表（全部主键为 UUID 文本 `$defaultFn(() => crypto.randomUUID())`，时间字段 `integer(..., { mode: "timestamp_ms" })`）：`projects`（`name` “NOT NULL，1–50 字符，`UNIQUE COLLATE NOCASE`”，`archived_at` 可空，`created_at` NOT NULL 默认 now）；`tags`（`name` “NOT NULL，1–20 字符，`UNIQUE COLLATE NOCASE`”，`is_preset` boolean “NOT NULL，默认 `false`”，`created_at`）；`recurrence_rules`（`frequency` “NOT NULL，`'daily' | 'weekly' | 'monthly'`”，`weekdays` integer “可空；位掩码，bit0=周日 … bit6=周六”，`month_day` integer “可空，1–31”，`timezone` text “NOT NULL，IANA 时区名”，`stopped_at` 可空，`created_at`）。NOCASE 唯一约束用表达式唯一索引 `uniqueIndex("tags_name_uq").on(sql\`${t.name} collate nocase\`)` 实现（projects 同理）
- [x] T008 在 `src/db/schema.ts` 重写 `tasks` 表（依赖 T007），字段与约束逐条按 data-model.md：`title` “NOT NULL，1–200 字符（trim 后）”；`notes` “NOT NULL，默认 `''`，≤5000 字符”；`priority` “NOT NULL，`'high' | 'medium' | 'low'`，默认 `'low'`”；`workflow_status` “NOT NULL，`'todo' | 'in_progress'`，默认 `'todo'`”；`completed_at`、`due_at` 可空；`due_has_time` “NOT NULL，默认 `true`”；`remind_offset_min` “可空，≥0”；`remind_at`、`reminder_seen_at` 可空；`project_id` “FK → projects.id，`ON DELETE SET NULL`”；`recurrence_rule_id` “FK → recurrence_rules.id，`ON DELETE SET NULL`”；`generated_from_task_id` “FK → tasks.id，`ON DELETE SET NULL`”（自引用用 `(): AnySQLiteColumn => tasks.id`）；`deleted_at` 可空；`created_at`、`updated_at`（`$onUpdate`）。索引：`tasks_active_idx (deleted_at, completed_at, due_at)`、`tasks_remind_idx (remind_at)`、`tasks_project_idx (project_id)`，以及部分唯一索引 `tasks_one_open_instance_uq`：`uniqueIndex(...).on(t.recurrenceRuleId).where(sql\`recurrence_rule_id IS NOT NULL AND completed_at IS NULL AND deleted_at IS NULL\`)`。**暂时保留旧的 `completed` 列**，供 T011 回填后再删除
- [x] T009 在 `src/db/schema.ts` 新增 `subtasks`（`task_id` “NOT NULL，FK → tasks.id，`ON DELETE CASCADE`”，`title` “NOT NULL，1–200 字符”，`completed_at` 可空，`position` integer “NOT NULL”从 0 开始，`created_at`；索引 `subtasks_task_idx (task_id, position)`）与 `task_tags`（`task_id`、`tag_id` 均 `ON DELETE CASCADE`，主键 `(task_id, tag_id)`，索引 `task_tags_tag_idx (tag_id)`），并导出各表的 `$inferSelect` / `$inferInsert` 类型（依赖 T008）
- [x] T010 运行 `pnpm db:generate` 生成 `drizzle/0001_*.sql`；人工核对生成的 SQL 包含部分唯一索引的 `WHERE` 子句、NOCASE 表达式索引、全部外键动作，且旧 `completed` 列仍在（不得手改已生成的迁移，若不符合则改 schema 重新生成）
- [x] T011 运行 `pnpm exec drizzle-kit generate --custom --name=seed_preset_tags_and_backfill` 生成 `drizzle/0002_seed_preset_tags_and_backfill.sql`，写入：(a) `INSERT OR IGNORE INTO tags (id, name, is_preset, created_at)` 预置“工作”“生活”“学习”（`is_preset = 1`，id 使用三个固定的 UUID 字面量）；(b) `UPDATE tasks SET completed_at = updated_at WHERE completed = 1`（research R9）
- [x] T012 从 `src/db/schema.ts` 删除 `tasks.completed`，运行 `pnpm db:generate` 生成 `drizzle/0003_*.sql`（拆成三个迁移是为了保证回填先于删列，不丢旧数据）；在 `src/db/index.ts` 确认连接开启 `PRAGMA foreign_keys = ON`，否则 CASCADE / SET NULL 不生效；把现有 `src/features/tasks/queries.ts`、`src/features/tasks/actions.ts`、`src/components/task-item.tsx` 中对 `completed` 的使用改为 `completedAt`，使 `pnpm db:migrate && pnpm check` 通过

### 纯逻辑模块

- [x] T013 [P] 编写 `src/features/tasks/status.test.ts`：`deriveDisplayStatus` 覆盖 `completed_at != null → 'done'`、`due_at < now → 'overdue'`（含 `due_at === now` 边界不算延期）、否则返回 `workflow_status`；`progress` 覆盖 `total = 0 → null`、1/4 → 25、1/3 → 33（`Math.round`）、4/4 → 100
- [x] T014 [P] 实现 `src/features/tasks/status.ts`（纯函数、不引入 `server-only`）：`deriveDisplayStatus(task, now)` 与 `progress(done, total)`，规则见 data-model.md「派生字段」，使 T013 通过
- [x] T015 [P] 编写 `src/features/tasks/time.test.ts`：`formatDue` 在 `Asia/Shanghai` 与 `America/New_York` 下的“今天 18:00 / 明天 15:00 / 11月2日 周日 15:00”格式、`dueHasTime = false` 只显示日期；`isValidTimeZone` 接受合法 IANA 名、拒绝任意字符串；`endOfLocalDay` 在 `Asia/Shanghai` 与 `America/New_York`（含夏令时切换日）下返回当地 23:59:59.999
- [x] T016 [P] 实现 `src/features/tasks/time.ts`（纯函数，前后端共用）：`formatDue(dueAt, dueHasTime, now, timeZone)`、`isValidTimeZone(tz)`、`endOfLocalDay(date, timeZone)`（返回当地 23:59:59.999，用 `@date-fns/tz` 的 `TZDate`）；另建 `src/features/tasks/timezone.ts`（`import "server-only"`）实现 `resolveTimeZone()`：读 `cookies()` 的 `tz`，`isValidTimeZone` 通过则用之，否则回退 `env.APP_TIMEZONE`（research R3；拆成两个文件是因为 `env.ts` 为 server-only，不能被客户端的预览代码引用）
- [x] T017 [P] 新建 `src/lib/form.ts` 与 `src/lib/form.test.ts`：导出 [server-actions.md「通用返回类型」](./contracts/server-actions.md) 中的 `FormState<V>` 与 `ConfirmKind` 类型；`optionalText(formData, key)`（trim 后空串视为 `undefined`）；`getAllUnique(formData, key)`（`getAll()` 后去重）；`fieldErrorsFrom(zodError)`；测试覆盖空白、去重、多值

### 界面外壳（类 ChatGPT，见 research R1/R2、contracts/ui-shell.md）

- [x] T018 [P] 重写 `src/app/globals.css` 的设计变量为 research R1 的浅色 / 深色两套值（`--background #ffffff/#212121`、`--foreground #0d0d0d/#ececec`、`--sidebar #f9f9f9/#171717`、`--surface #ffffff/#303030`、`--surface-hover #ececec/#2f2f2f`、`--border #e5e5e5/#3a3a3a`、`--muted #5d5d5d/#b4b4b4`、`--primary #0d0d0d/#ffffff`、`--primary-foreground #ffffff/#0d0d0d`、`--danger #d92d20/#f97066`）并映射为 Tailwind 主题色；新增 `[popover]` 抽屉从左滑入样式（150–200ms），`@media (prefers-reduced-motion: reduce)` 下关闭过渡；焦点环 `focus-visible:ring-2 ring-[--foreground]/40`
- [x] T019 [P] 新建 `src/components/shell/timezone-sync.tsx`（客户端组件）：首次挂载时把 `Intl.DateTimeFormat().resolvedOptions().timeZone` 写入 `tz` cookie（`max-age` 1 年、`path=/`、`SameSite=Lax`），值与原值不同时调用 `router.refresh()`
- [x] T020 [P] 新建 `src/components/shell/offline-banner.tsx` 与 `src/components/shell/use-offline-guard.ts`：横幅监听 `online` / `offline` 事件，断网时显示 `role="alert"` “网络不可用，修改不会被保存”（顶部、safe-area-top）；`useOfflineGuard()` 返回 `onSubmit` 处理器，`navigator.onLine === false` 时 `preventDefault()` 并通过 toast 显示“网络不可用，未保存”，表单内容不清空；另建 `src/components/shell/use-form-draft.ts`：`useFormDraft(formKey, formRef)` 在提交时把表单全部字段（含隐藏字段如 `requestId`）写入 `sessionStorage` 的 `draft:<formKey>`，`clearDraft()` 在 action 返回 `ok` 后调用；挂载时若有草稿则逐字段填回，只覆盖当前值仍等于 `defaultValue` 的字段（不覆盖水合前用户已输入的内容），有字段被恢复时显示 `role="status"` “已恢复未保存的修改”；另建 `src/components/shell/use-form-draft.test.ts`（文件顶部 `// @vitest-environment happy-dom`，见 T002）覆盖：空表单填回、详情表单（字段为已保存值）填回、用户已改动的字段不覆盖、`requestId` 一并恢复、`clearDraft` 后不再填回（不覆盖水合前已输入的内容），不自动提交（FR-035、research R10）
- [x] T021 [P] 新建 `src/components/shell/toast-region.tsx`：`ToastProvider` + `useToast()`，`showToast({ tone: "status" | "alert", message, action?: { label, onClick }, durationMs? })`；`role="status"` 与 `role="alert"` 两个区域，顶部居中、`pt-[env(safe-area-inset-top)]`；未传 `durationMs` 时需手动关闭；每条有“关闭”按钮（`size-11`）
- [x] T022 [P] 新建 `src/components/shell/top-bar.tsx`：sticky 顶栏 `pt-[env(safe-area-inset-top)]`，左侧 button “打开侧栏”（`popovertarget="sidebar"`，桌面端切换收起并写 `localStorage`，仅作增强），中间显示视图标题（prop），右侧插槽留给筛选 / 排序 / 搜索（US2 填充）
- [x] T023 新建 `src/components/shell/sidebar.tsx`：`<nav aria-label="主导航">`；移动端（<1024px）为 `id="sidebar" popover="auto"` 抽屉，桌面常驻 260px；条目：link “新建任务”（`/#composer`）、link “搜索任务”（`/?focus=search`）、“全部任务”（`/`）、“回收站”（`/trash`）、“管理”（`/manage`）；当前视图条目 `aria-current="page"`、背景 `--surface-hover`；移动端选择条目后关闭抽屉；预留“已延期”入口、项目 / 标签分组与计数的插槽（US2、US3 填充；“已延期”入口要等 US2 的状态筛选可用后才加，见 T065）
- [x] T024 重写 `src/app/layout.tsx`（依赖 T018–T023）：`ToastProvider` 包裹，桌面为侧栏 + 内容列（`max-w-3xl mx-auto`、底部留出 Composer 高度的内边距）、移动端为抽屉；挂载 `<OfflineBanner>`、`<TimezoneSync>`；`min-h-dvh`；`viewport.themeColor` 的深色值改为 `#212121`；删除 `src/components/app-header.tsx`
- [x] T025 [P] 改写 `src/app/error.tsx`：显示“保存失败，请检查网络后重试”（`role="alert"`）与“重试”按钮（调用 `reset`，`min-h-11`）；`reset` 后表单重新挂载，由 `useFormDraft` 填回草稿（research R10）
- [x] T026 [P] 新建 `src/components/tasks/confirm-panel.tsx`：非模态内联 `role="alertdialog"` 区域，props `{ title, description, confirmLabel, cancelHref | onCancel, children }`；“确认”按钮放在调用方传入的 `<form>` 中（携带 `confirm=1` 或 `scope` 隐藏字段），无 JS 时同样可用；出现时把焦点移到区域标题（research R2）

**Checkpoint**: `pnpm db:migrate && pnpm check && pnpm build` 通过；新外壳在三个视口下可显示，旧任务列表仍能工作

---

## Phase 3: User Story 1 - 任务的创建、编辑、完成、删除与恢复 (Priority: P1) 🎯 MVP

**Goal**: 在新外壳中完成任务的创建、编辑标题与备注、完成 / 撤销完成、软删除 + 撤销、回收站恢复与彻底删除，以及底部默认折叠的“已完成（N）”分组

**Independent Test**: 空列表中创建任务 → 编辑标题和备注 → 标记完成（进入“已完成（1）”）→ 展开分组撤销完成 → 删除并撤销 → 再删除 → 在回收站恢复 → 再删除并彻底删除（quickstart「US1」1–6 步）

### Tests for User Story 1 ⚠️

> 先写这些测试，确认它们在实现前失败

- [x] T027 [P] [US1] 扩展 `src/features/tasks/validation.test.ts`：`createTaskSchema` 的 `requestId` 必须为 uuid；`title` “trim 后 1–200 字符”（空白 → “请输入任务标题”，201 字符 → “标题不能超过 200 个字符”）；`notes` “≤5000 字符”、缺省为 `''`；`updateTaskSchema` 的 `id` 为 uuid
- [x] T028 [P] [US1] 新建 `src/features/tasks/actions.integration.test.ts`（使用 T003/T004）：`createTask` 用同一 `requestId` 提交两次只插入一条且第二次返回 `ok`；空白标题返回 `fieldErrors.title` 并回填 `values`；`completeTask` 设置 `completed_at`；`uncompleteTask` 后 `workflow_status` 不变（`in_progress` 的任务撤销完成后仍为 `in_progress`）；`deleteTask` 只设置 `deleted_at`；`restoreTask` 置空 `deleted_at`；`purgeTask` 无 `confirm` 时不删除、有 `confirm=1` 时物理删除并级联删除 `subtasks`、`task_tags`；删除超过 30 天的任务不出现在 `listTrash()` 中，并被 `purgeExpiredTrash()` 物理删除；对不存在 / 已在回收站的 id 返回 `formError: "任务不存在或已被删除"`
- [x] T029 [P] [US1] 更新 `e2e/tasks.spec.ts`（宪章 III：保留原 3 个用例的语义，只换选择器为 ui-shell 的可访问名称）：创建 → 完成 → 删除；空白标题被拒绝且输入保留；小屏无横向滚动。新增用例：编辑标题和备注后列表显示新标题；完成后进入折叠的“已完成（1）”，展开后“标记为未完成”回到列表；删除后 toast “已删除「X」· 撤销”点击撤销任务回来；回收站显示“30 天后彻底删除”并可恢复；彻底删除需经确认区
- [x] T030 [P] [US1] 新建 `e2e/no-js.spec.ts`（用 `page.route` 拦截脚本请求使页面不水合，不用 `javaScriptEnabled: false`，原因见 research R13）：创建任务、标记完成、删除后出现带“撤销”按钮的横幅，点击撤销任务恢复（research R8）

### Implementation for User Story 1

- [x] T031 [US1] 改写 `src/features/tasks/validation.ts`：`createTaskSchema`（`requestId: z.uuid()`，`title` 按 data-model “trim 后 1–200 字符”，错误文案“请输入任务标题” / “标题不能超过 200 个字符”，`notes` “≤5000 字符”默认 `''`）、`updateTaskSchema`（`id` + `title` + `notes`）、`taskIdSchema`、`purgeConfirmSchema`（`confirm: z.literal("1")`）；导出 `TASK_TITLE_MAX = 200`、`TASK_NOTES_MAX = 5000`；字段结构为后续故事扩展留出空间
- [x] T032 [P] [US1] 新建 `src/features/tasks/trash.ts`（`import "server-only"`，不能放进 `"use server"` 的 actions.ts，否则会被暴露为 action）：`TRASH_RETENTION_MS = 30 * 24 * 3600 * 1000`、`trashCutoff(now)`、`purgeExpiredTrash()`（物理删除 `deleted_at < now - 30 天` 的任务，依赖 `ON DELETE CASCADE` 清理子表）
- [x] T033 [US1] 改写 `src/features/tasks/queries.ts`（`import "server-only"`，每个函数先 `await connection()`）：`listTasks()` 返回裁剪后的 `TaskListItem`（data-model「读模型」：`id, title, priority, displayStatus, dueAt, dueHasTime, isRecurring, projectName, tags[{id,name}], progress, completedAt`，`displayStatus` 用 `deriveDisplayStatus` 计算），按 `{ open: TaskListItem[], completed: TaskListItem[] }` 分组，只含 `deleted_at IS NULL` 的任务；`getTaskDetail(id)` 返回 `TaskDetail`，不存在或已删除返回 `null`；`listTrash()` 返回 `TrashItem { id, title, deletedAt, purgeAt }`，按 `deleted_at` 倒序并排除超过 30 天的记录
- [x] T034 [US1] 改写 `src/features/tasks/actions.ts`（`"use server"`，依赖 T031–T033）：`createTask(prev, formData)`（`requestId` 作为新任务 id，主键冲突视为重复提交并返回 `{ ok: true }`）、`updateTask(prev, formData)`（标题、备注）、`completeTask(id, formData?)`、`uncompleteTask(id)`、`deleteTask(id, formData?)`（软删除；表单带 `nojs=1` 时 `redirect("/?undo=<id>")`）、`restoreTask(id)`、`purgeTask(id, formData)`（要求 `confirm=1`）；返回 `FormState`（T017），失败时回填 `values` 与 `fieldErrors`（FR-008）；每个 action 末尾 `revalidatePath("/", "layout")` 与 `after(purgeExpiredTrash)`；删除旧的 `toggleTask`
- [x] T035 [P] [US1] 新建 `src/components/composer/composer.tsx`（客户端组件）与 `src/components/composer/composer-slot.tsx`（服务端组件，放在 `<Suspense>` 内，`await connection()` 后用 `crypto.randomUUID()` 生成初始 `requestId` 传入，避免预渲染时固定随机值）：`<form aria-label="新建任务" id="composer">`，`useActionState(createTask)`；textarea “任务标题”（`text-base`、`enterKeyHint="send"`），Enter 提交、Shift+Enter 换行，输入法组字中（`event.nativeEvent.isComposing`）按 Enter 不提交；提交按钮 “添加任务”（圆形 ↑，`size-11`，`disabled={pending}`）；错误 `role="alert"` 并用 `aria-describedby` 关联输入框；输入框为非受控组件（`defaultValue` 回填 `values`），水合时不得清空已输入内容；失败时保留输入；接入 `useFormDraft("composer")`（草稿包含 `requestId`，失败后填回的是原 `requestId`，再次提交可被服务端识别为重复提交，FR-033），只有 action 返回 `ok` 后才清空表单与草稿并在客户端生成新的 `requestId`；接入 `useOfflineGuard`；`ComposerSlot` 的 Suspense 占位与 Composer 同尺寸，避免布局跳动；`fixed bottom-0`、`rounded-[28px]`、`pb-[max(0.75rem,env(safe-area-inset-bottom))]`；访问 `/#composer` 时聚焦输入框
- [x] T036 [P] [US1] 新建 `src/components/tasks/task-row.tsx`（由 `src/components/task-item.tsx` 迁移改造）：`<li>`；复选按钮 “标记为已完成：{标题}” / “标记为未完成：{标题}”（`aria-pressed`，`size-11`，`<form action={completeTask.bind(null, id)}>`）；标题为 link 到 `/tasks/[id]`；行尾 “⋯” 按钮（`popovertarget`）打开菜单，菜单中有“删除”；删除表单在未水合时渲染隐藏字段 `nojs=1`（客户端组件水合后不再渲染）；有 JS 时删除成功后调用 `showToast({ message: "已删除「X」", action: { label: "撤销", onClick: restoreTask }, durationMs: 5000 })`；预留次要信息行（优先级、截止时间、已延期、进度、🔁、标签由后续故事填充）
- [x] T037 [P] [US1] 新建 `src/components/tasks/completed-group.tsx`：`<details>`（默认不 `open`），summary “已完成（N）”，N 为当前视图中已完成任务数（受当前筛选与搜索过滤），内部复用 `TaskRow`（FR-036）
- [x] T038 [US1] 新建 `src/components/tasks/task-list.tsx`（服务端组件，由 `src/components/task-list.tsx` 迁移，依赖 T033、T036、T037）：调用 `listTasks()`，渲染未完成任务 `<ul>` 与底部 `CompletedGroup`，提供 `TaskListSkeleton`；列表为空时显示空状态说明；删除旧文件 `src/components/task-list.tsx`、`src/components/task-form.tsx`、`src/components/task-item.tsx`
- [x] T039 [US1] 新建 `src/components/tasks/undo-banner.tsx`（服务端组件）：读取 `?undo=<id>`（用 `taskIdSchema` 校验，非法则不渲染），任务仍在回收站时渲染 `role="status"` 横幅“已删除「X」”与“撤销”表单（`action={restoreTask.bind(null, id)}`），用于无 JS 的撤销（research R8）
- [x] T040 [US1] 改写 `src/app/page.tsx`（依赖 T035、T038、T039）：顶栏标题“全部任务”；`<Suspense>` 内依次渲染 `UndoBanner`、`TaskList`；底部渲染 `ComposerSlot`（自身在 `<Suspense>` 内）
- [x] T041 [P] [US1] 新建 `src/components/tasks/task-detail-form.tsx`（客户端组件）：`useActionState(updateTask)`，label 为“标题”的输入框与“备注”textarea（`text-base`，`maxLength` 200 / 5000），按钮“保存”；校验错误 `role="alert"` 关联字段；输入框为非受控组件（`defaultValue` 为任务的已保存值），失败保留输入；接入 `useFormDraft("task:<id>")`（字段仍为已保存值时用草稿覆盖，从而恢复请求途中断网前的修改，FR-035）与 `useOfflineGuard`；另有“标记为已完成” / “标记为未完成”与“删除”按钮（删除后跳回 `/`）
- [x] T042 [US1] 新建 `src/app/tasks/[id]/page.tsx`（依赖 T033、T041）：在 `<Suspense>` 内读取 `params`，`taskIdSchema` 校验失败或 `getTaskDetail` 返回 `null` 时调用 `notFound()`（routes.md）；顶栏标题为任务标题；渲染 `TaskDetailForm`
- [x] T043 [P] [US1] 新建 `src/app/trash/page.tsx` 与 `src/components/tasks/trash-list.tsx`：顶栏标题“回收站”；`<Suspense>` 内调用 `listTrash()`；每条显示标题与“X 天后彻底删除”（由 `purgeAt` 计算）、按钮“恢复”、按钮“彻底删除”；点“彻底删除”后通过 `ConfirmPanel`（T026）确认，确认表单提交 `confirm=1` 给 `purgeTask`；回收站为空时显示空状态

**Checkpoint**: US1 可独立演示（MVP）；`pnpm check` 与 `pnpm test:e2e -g "tasks|no-js"` 三视口通过

---

## Phase 4: User Story 2 - 多维度分类与筛选 (Priority: P2)

**Goal**: 标签、项目、优先级、手动状态；按维度组合筛选（同维度“或”，跨维度“且”）、排序、关键词搜索；标签与项目的管理

**Independent Test**: quickstart「US2」1–6 步：预置标签可见并可新建；组合筛选只剩符合条件的任务；搜索命中备注与子任务标题并可叠加筛选；项目视图显示“已完成 X / 共 Y”；删除标签时提示受影响任务数，确认后任务保留

### Tests for User Story 2 ⚠️

- [x] T044 [P] [US2] 新建 `src/features/tags/validation.test.ts`：`name` trim 后 1–20 字符，空白与 21 字符被拒绝
- [x] T045 [P] [US2] 新建 `src/features/projects/validation.test.ts`：`name` trim 后 1–50 字符；`archived` 只接受 `"1" | "0"`
- [x] T046 [P] [US2] 扩展 `src/features/tasks/validation.test.ts` 并新建 `src/features/tasks/search.test.ts`：`listQuerySchema`（routes.md）对非法值静默忽略（按未设置处理）、`q` 空白视为未设置、`q` 超过 100 字符被截断或忽略（与实现保持一致并写明）、`tag` / `priority` / `status` 多值去重、`sort` 默认 `due`；`tagIds` 去重后最多 10 个；`escapeLike` 正确转义 `%`、`_`、`\`
- [x] T047 [P] [US2] 新建 `src/features/tags/actions.integration.test.ts`：同名（不区分大小写，如“Work”与“work”）返回 `fieldErrors.name: ["标签已存在"]`；`deleteTag` 在关联任务数 > 0 且无 `confirm` 时返回 `needsConfirm: { kind: "delete-tag", count }`，确认后标签与 `task_tags` 删除、任务保留；预置标签可重命名和删除
- [x] T048 [P] [US2] 新建 `src/features/projects/actions.integration.test.ts`：同名返回字段错误；`deleteProject` 的 `needsConfirm` 计数正确，确认后任务的 `project_id` 置空；`setProjectArchived` 设置 / 清空 `archived_at`
- [x] T049 [P] [US2] 新建 `src/features/tasks/queries.integration.test.ts`：`listTasks(filters)` 同维度“或”、跨维度“且”；状态按显示状态匹配（选“待办”不包含已延期的待办）；`status` 含 `done` 时已完成任务出现在 `open` 结果中，否则 `completed` 分组同样受 `q`、`tag`、`project`、`priority` 过滤；关键词匹配标题、备注与子任务标题，英文不区分大小写，`%` / `_` 按字面量匹配；回收站任务不参与搜索；归档项目的任务只在 `project=<该项目>` 时出现；三种排序（`due`：有截止时间的升序在前、无截止时间的按创建时间倒序在后；`priority`：高 → 中 → 低；`created`：倒序）；`getProjectSummary` 返回 `已完成 X / 共 Y` 且只统计未删除任务
- [x] T050 [P] [US2] 新建 `e2e/categories.spec.ts`：按 quickstart「US2」1–6 步编写，使用 ui-shell 中“选择标签”“设置优先级”“选择项目”“筛选”“排序：截止时间”、searchbox “搜索任务”等可访问名称；另加一个计时断言：从停止输入关键词到结果列表更新不超过 1 秒（SC-003 的端到端部分，数据量以 T104 为准）

### Implementation for User Story 2

- [x] T051 [P] [US2] 新建 `src/features/tags/validation.ts`：`tagNameSchema`（trim、1–20 字符）、`createTagSchema`、`renameTagSchema`（`id: z.uuid()` + `name`）、`deleteTagSchema`（`confirm?: "1"`）
- [x] T052 [P] [US2] 新建 `src/features/projects/validation.ts`：`projectNameSchema`（trim、1–50 字符）、`createProjectSchema`、`renameProjectSchema`、`setProjectArchivedSchema`（`archived: z.enum(["1", "0"])`）、`deleteProjectSchema`
- [x] T053 [US2] 新建 `src/features/tags/queries.ts`（`listTags()` 返回 `{ id, name, isPreset, taskCount }`，`taskCount` 只计未删除任务）与 `src/features/tags/actions.ts`（`createTag`、`renameTag`：NOCASE 唯一冲突 → `fieldErrors.name: ["标签已存在"]`；`deleteTag(id, formData)`：关联数 > 0 且无 `confirm` → `needsConfirm: { kind: "delete-tag", count }`），遵循通用 action 约定（依赖 T051）
- [x] T054 [US2] 新建 `src/features/projects/queries.ts`（`listProjects()` 分为 `active` 与 `archived`；`getProjectSummary(id)` 返回 `{ name, done, total }`，`count(completed_at not null) / count(*)` 且只统计未删除任务）与 `src/features/projects/actions.ts`（`createProject`、`renameProject`、`setProjectArchived`、`deleteProject`，规则同 T053，`kind: "delete-project"`）（依赖 T052）
- [x] T055 [P] [US2] 新建 `src/features/tasks/search.ts`（纯函数）：`escapeLike(keyword)` 转义 `\`、`%`、`_`，配合 `LIKE ? ESCAPE '\'` 使用（research R12）
- [x] T056 [US2] 扩展 `src/features/tasks/validation.ts`：`createTaskSchema` / `updateTaskSchema` 增加 `priority`（`z.enum(["high", "medium", "low"])`，默认 `"low"`）、`tagIds`（uuid 数组，去重后 ≤10）、`projectId`（可选 uuid）；新增 `setWorkflowStatusSchema`（`status: z.enum(["todo", "in_progress"])`）；新增 `listQuerySchema`：`q`（trim 后 1–100 字符，空白视为未设置）、`tag`（多值 uuid）、`project`（单值 uuid）、`priority`（多值）、`status`（多值 `todo|in_progress|overdue|done`）、`sort`（`due` 默认 | `priority` | `created`），各字段解析失败时回退为未设置而非报错；`focus` 参数不属于筛选条件，由 `SearchBox` 自行读取（routes.md）
- [x] T057 [US2] 扩展 `src/features/tasks/queries.ts` 的 `listTasks(filters)`（依赖 T055、T056）：按 T049 中的规则拼接条件——标签 `EXISTS (SELECT 1 FROM task_tags WHERE tag_id IN (...))`；状态用与 `deriveDisplayStatus` 等价的 SQL 条件（overdue = `completed_at IS NULL AND due_at < now`，todo / in_progress 需额外满足 `due_at IS NULL OR due_at >= now`）；关键词 `title LIKE ? OR notes LIKE ? OR EXISTS (SELECT 1 FROM subtasks WHERE task_id = tasks.id AND title LIKE ?)`；未指定 `project` 时排除归档项目中的任务；`status` 含 `done` 时已完成任务并入主结果，否则 `completed` 分组应用除 `status` 外的全部条件（FR-036）；三种排序；`TaskListItem` 填充 `tags`、`projectName`、`priority`
- [x] T058 [US2] 扩展 `src/features/tasks/actions.ts`：`createTask` / `updateTask` 写入 `priority`、`project_id`，并在同一事务内整体替换 `task_tags`；新增 `setWorkflowStatus(id, formData)`（只改 `workflow_status`，已完成任务拒绝并返回 `formError`）（FR-013、015）
- [x] T059 [P] [US2] 新建 `src/components/composer/chip.tsx`：显示已设置的值（如“⚑ 高 ✕”），✕ 按钮的可访问名称为“清除{字段名}”（如“清除优先级”），`size-11` 的触控区域
- [x] T060 [US2] 新建 `src/components/composer/priority-picker.tsx`、`src/components/composer/tag-picker.tsx`、`src/components/composer/project-picker.tsx`（各自为 `popover`，触发按钮分别为“设置优先级”“选择标签”“选择项目”；标签为多选复选框并可就地新建标签；项目选择不列出归档项目），并在 `src/components/composer/composer.tsx` 中接入工具条、chip 与对应隐藏字段（依赖 T059）
- [x] T061 [P] [US2] 新建 `src/components/tasks/filter-bar.tsx`：button “筛选” / “筛选（n）”（n 为激活条件数）打开 `popover`，内部为 `method="get"` 的 `<form>`，含标签、优先级、状态多选与“应用”“清除筛选”；有 JS 时改动后 `router.replace` 立即生效；另含 button “排序：{当前排序}”打开单选 popover；表单保留 `q` 与 `project`
- [x] T062 [P] [US2] 新建 `src/components/tasks/search-box.tsx`：`<form method="get">` 内 `<input type="search" aria-label="搜索任务" class="text-base">`；有 JS 时 300ms 防抖后 `router.replace` 更新 `?q=`（组字过程中不触发），保留其他筛选参数；URL 含 `focus=search` 时自动聚焦
- [x] T063 [US2] 扩展 `src/components/tasks/task-row.tsx` 与 `src/components/tasks/task-list.tsx`：次要信息行只显示非默认值（FR-017）：优先级“高”（实心旗标 + 文字）、“中”（半实心 + 文字），“低”不显示；状态“进行中”显示文字徽标，“待办”不显示；以及标签名；“⋯”菜单增加“设为进行中” / “设为待办”（调用 `setWorkflowStatus`）；筛选或搜索后结果为空时显示空状态说明与 link “清除筛选/搜索”（链接到仅保留 `project` 的 URL）
- [x] T064 [US2] 扩展 `src/app/page.tsx`（依赖 T057、T061–T063）：在 `<Suspense>` 内 `await searchParams` 并用 `listQuerySchema` 解析后传给 `TaskList`；顶栏右侧放入 `SearchBox`、`FilterBar`；有 `project` 参数时顶栏标题为项目名，页头显示“已完成 X / 共 Y”（`getProjectSummary`）
- [x] T065 [US2] 扩展 `src/components/shell/sidebar.tsx`：在 `<Suspense>` 内渲染“项目”分组（link `/?project=<id>`，“+”为 link 到 `/manage#projects`，归档项目收在默认折叠的 `<details>` “已归档”中）与“标签”分组（link `/?tag=<id>`）；在“全部任务”下方加入“已延期”入口（link `/?status=overdue`，计数由 US3 的 T080 补上）；归档项目中的任务不计入侧栏计数（FR-011）；当前视图条目 `aria-current="page"`
- [x] T066 [US2] 新建 `src/app/manage/page.tsx` 与 `src/components/manage/tag-manager.tsx`、`src/components/manage/project-manager.tsx`：顶栏标题“管理”；标签与项目的新建、重命名、删除，项目的归档 / 取消归档；删除时若 action 返回 `needsConfirm`，用 `ConfirmPanel` 显示“{count} 个任务使用此标签/项目，确认删除？”，确认后提交 `confirm=1`；表单错误 `role="alert"`
- [x] T067 [US2] 扩展 `src/components/tasks/task-detail-form.tsx`：增加优先级单选（文字“高 / 中 / 低”）、标签多选、项目选择（不列出归档项目，但保留当前已选的归档项目）、手动状态“待办 / 进行中”切换（已完成时禁用）

**Checkpoint**: US1 与 US2 均可独立工作；`e2e/categories.spec.ts` 三视口通过

---

## Phase 5: User Story 3 - 截止日期与提醒 (Priority: P3)

**Goal**: 精确时间与中文相对时间设置截止时间、保存前预览、已延期自动判定、应用内提醒（打开时准点显示、未打开时下次补显示、每条只显示一次）

**Independent Test**: quickstart「US3」1–5 步；用 `page.clock` 控制时间验证准点提醒与补显示

### Tests for User Story 3 ⚠️

- [x] T068 [P] [US3] 新建 `src/features/tasks/due-parser.test.ts`（表驱动，固定 `now` 与 `Asia/Shanghai`）：覆盖 FR-019 与 research R4 的全部写法——`今天`、`明天`、`后天`、`大后天`、`N天后`（阿拉伯数字与中文数字一至三十一）、`N周后`、`N小时后`、`N分钟后`、`下周X`、`周X` / `星期X`（本周未过取本周，否则下周）、`M月D日` / `M月D号`、`M/D`、`[上午|早上|中午|下午|晚上]H点[半|M分]`、`H:MM`、日期与钟点组合（如“明天下午3点”）；只有日期 → `hasTime = false` 且为当地 23:59:59.999；只有钟点且已过 → 明天；“过阵子”等无法识别 → `{ ok: false, examples }`；另用 `America/New_York` 验证夏令时切换日
- [x] T069 [P] [US3] 扩展 `src/features/tasks/validation.test.ts`：`remindOffsetMin` 为 0–525600 的整数；设置提醒但无截止时间 → 校验失败；`dueHasTime = false` 时设置提醒 → 校验失败，错误为“只设日期的任务不能设置提醒”（FR-021）；`dueText` 与 `dueAt` 同时提供时以 `dueAt` 为准；两者都为空 = 清除截止时间
- [x] T070 [P] [US3] 新建 `src/features/tasks/reminders.integration.test.ts`：`createTask` 用 `dueText` 在服务端按 `tz` 解析，失败返回 `fieldErrors.dueText`；截止时间在过去时保存成功并返回 `warning`；`updateTask` 修改 `due_at` 或偏移量时重算 `remind_at` 并清空 `reminder_seen_at`；清除截止时间、或把截止时间改为只设日期时，同时清空 `remind_offset_min`、`remind_at`、`reminder_seen_at`；修改截止时间后自定义提醒按原提前量平移；`completeTask`、`deleteTask` 后 `remind_at` 为 NULL（FR-023）；`getDueReminders()` 返回已到期且未显示的提醒与未来 24 小时内的提醒，排除已完成和已删除的任务；`markRemindersSeen` 超过 50 个 id 或含非法 uuid 时拒绝
- [x] T071 [P] [US3] 新建 `e2e/due-reminders.spec.ts`（`page.clock` 控制时间）：输入“3天后”与“明天下午3点”时出现 `role="status"` 预览；“过阵子”显示示例且不保存；页面打开时到点 1 分钟内出现提醒 toast；关闭页面后提醒到期，重新打开立即出现一次，刷新后不再出现；截止时间设在过去时保存前提示、保存后显示“已延期”，改到未来后恢复“待办”

### Implementation for User Story 3

- [x] T072 [US3] 实现 `src/features/tasks/due-parser.ts`（纯函数，前后端共用，不引入 `server-only`）：`parseDueText(text, now, timeZone)` 返回 `{ ok: true, dueAt: Date, hasTime: boolean } | { ok: false, examples: string[] }`，语法按 research R4，日历运算使用 `@date-fns/tz` 的 `TZDate` 与 `date-fns`，`下午 / 晚上` 的 1–11 点加 12 小时，使 T068 通过
- [x] T073 [US3] 扩展 `src/features/tasks/validation.ts`：`createTaskSchema` / `updateTaskSchema` 增加 `dueText?`、`dueAt?`（ISO 字符串）、`dueHasTime?`、`remindOffsetMin?`（0–525600 整数；无截止时间或 `dueHasTime = false` 时校验失败，FR-021）、`remindAt?`（自定义提醒时刻，由 action 换算为偏移量）；新增 `markRemindersSeenSchema`（`z.array(z.uuid()).max(50)`）
- [x] T074 [US3] 扩展 `src/features/tasks/actions.ts`：`createTask` / `updateTask` 用 `resolveTimeZone()` 与 `parseDueText` 在服务端解析 `dueText`（`dueAt` 优先）；`dueHasTime = false` 时 `due_at = endOfLocalDay`；计算 `remind_at = due_at - remind_offset_min`，变化时清空 `reminder_seen_at`；截止时间早于当前时间时返回 `warning: "截止时间早于当前时间"`；清除截止时间或改为只设日期时同时清除提醒（清除截止时间还会解除重复规则，US4 起生效）；`dueHasTime = false` 且提供了提醒 → `fieldErrors.remindOffsetMin`；自定义提醒时刻换算为提前量存储；`completeTask`、`deleteTask` 把 `remind_at` 置空（FR-023）；新增 `markRemindersSeen(ids)` 设置 `reminder_seen_at = now`
- [x] T075 [US3] 扩展 `src/features/tasks/queries.ts`：`getDueReminders()` 返回 `DueReminder { taskId, title, dueAt, dueHasTime, remindAt }`，包含 (a) `remind_at <= now AND reminder_seen_at IS NULL` 与 (b) 未来 24 小时内的提醒，只取未完成、未删除的任务；`getOverdueCount()` 供侧栏使用（只计未完成、未删除且不属于归档项目的已延期任务，FR-011）；`TaskListItem` 与 `TaskDetail` 填充 `dueAt`、`dueHasTime`、`remindOffsetMin`
- [x] T076 [P] [US3] 新建 `src/components/composer/due-picker.tsx`：button “设置截止时间”打开 popover；textbox “截止时间（如：3天后、明天下午3点）”（`text-base`）；快捷按钮“今天”“明天”“3天后”“下周一”；`<input type="datetime-local" aria-label="选择具体时间">`；输入时用 `parseDueText`（时区取 `Intl.DateTimeFormat().resolvedOptions().timeZone`）实时在 `role="status"` 中显示“→ 11月2日 周日 15:00”，无法识别时显示可用写法示例；换算结果早于当前时间时，预览追加“截止时间早于当前时间”提示（保存前提示，Edge Case）；确认后写入隐藏字段 `dueAt`、`dueHasTime`（无 JS 时直接提交 `dueText`，research R4）
- [x] T077 [P] [US3] 新建 `src/components/composer/reminder-picker.tsx`：button “设置提醒”打开 popover，单选“准时”“提前 5 分钟”“提前 30 分钟”“提前 1 小时”“提前 1 天”与“自定义时间”（`datetime-local`）；未设置截止时间、或截止时间只设了日期时按钮禁用，并旁注“需先设置具体时刻”（FR-021）
- [x] T078 [P] [US3] 新建 `src/components/reminders/reminder-center.tsx`（客户端组件）：接收 `DueReminder[]`，已到期的立即用 `showToast` 显示“⏰ {标题} · 截止 {时间} · 查看 / 关闭”（需手动关闭；“查看” link 到 `/tasks/[id]`），未来的用 `setTimeout` 到点显示；显示后调用 `markRemindersSeen`；同一提醒在本会话中只显示一次（按 `taskId + remindAt` 去重）；`visibilitychange` 变为可见时 `router.refresh()`
- [x] T079 [US3] 新建 `src/components/reminders/reminder-feed.tsx`（服务端组件，调用 `getDueReminders()`）并在 `src/app/layout.tsx` 中用 `<Suspense fallback={null}>` 挂载，把数据传给 `ReminderCenter`（research R7）
- [x] T080 [US3] 扩展 `src/components/tasks/task-row.tsx` 与 `src/components/shell/sidebar.tsx`：任务行显示格式化后的截止时间（`formatDue`，服务端按 `resolveTimeZone()` 格式化）；已延期显示 `--danger` 文字 + 时钟图标 + “已延期”字样；侧栏“已延期”条目显示 `getOverdueCount()` 计数（在 `<Suspense>` 内）
- [x] T081 [US3] 在 `src/components/composer/composer.tsx` 接入 `DuePicker` 与 `ReminderPicker`：显示“📅 明天 15:00 ✕”“🔔 提前 30 分钟 ✕”chip（✕ 为“清除截止时间”“清除提醒”）；清除截止时间、或截止时间改为只设日期时，同时清除提醒 chip 与对应隐藏字段；action 返回 `warning` 时以 `role="status"` 显示提示
- [x] T082 [US3] 扩展 `src/components/tasks/task-detail-form.tsx`：增加截止时间（复用 `DuePicker` 的输入与预览）与提醒设置；截止时间设在过去时显示 `warning`

**Checkpoint**: US1–US3 均可独立工作；`e2e/due-reminders.spec.ts` 三视口通过

---

## Phase 6: User Story 4 - 重复任务 (Priority: P4)

**Goal**: 每天 / 每周（可多选星期）/ 每月（按日期）重复；完成时按实际完成时刻生成下一次实例；编辑与删除时选择范围；任一时刻最多一个未完成实例

**Independent Test**: quickstart「US4」1–5 步；月末与跨年、夏令时由单元测试覆盖

**依赖**: 需要 US3 的截止时间能力（FR-024“为有截止时间的任务设置重复规则”）

### Tests for User Story 4 ⚠️

- [x] T083 [P] [US4] 新建 `src/features/tasks/recurrence.test.ts`：`nextOccurrence(rule, from, dueHasTime)` 覆盖 US4 场景 1（2026-11-02 周一 08:30 完成每周一的任务 → 2026-11-09 08:30）、场景 2（3 天前已延期的每日任务今天 15:00 完成 → 明天 15:00）、场景 3（每月 31 号在 11 月 → 11 月 30 日；2 月 → 28/29 日）；每周多选星期；本月目标日期还在 `from` 之后时取本月；跨年（12 月 31 日 → 1 月）；`dueHasTime = false` 时为当日 23:59:59.999；`America/New_York` 夏令时切换日钟点保持不变；`weekdays` 位掩码编码 / 解码（bit0=周日 … bit6=周六）
- [x] T084 [P] [US4] 新建 `src/features/tasks/recurrence.integration.test.ts`：完成重复实例后在同一事务内生成下一次实例，复制 title、notes、priority、project、tags、remind_offset_min 与子任务结构（子任务全部未完成），`workflow_status = 'todo'`，`generated_from_task_id` 指向本实例；部分唯一索引阻止同一规则出现第二个未完成实例；撤销完成时删除尚未完成的自动生成实例，若该实例已完成则本实例的 `recurrence_rule_id` 置空；`deleteTask` 缺 `scope` 返回 `needsConfirm: { kind: "recurring-scope" }`，`scope=this` 软删除并以删除时刻生成下一次实例，`scope=stop` 设置 `stopped_at` 且不再生成；`restoreTask` 在规则已有其他未完成实例或已停止时转为普通任务；`updateTask` 修改截止时间但缺 `scope` 时返回 `needsConfirm`；`this` 只改当前实例；`future` 按新截止日期更新规则（每周规则把原截止日的星期位替换为新截止日的星期位、每月规则改为新日号、每天规则不变）；只修改规则本身（如每周一改为每天）时不返回 `needsConfirm`，规则直接更新且当前实例的 `due_at` 不变
- [x] T085 [P] [US4] 新建 `e2e/recurrence.spec.ts`（`page.clock` 控制时间）：按 quickstart「US4」1–4 步，使用“设置重复”按钮与确认区中的“仅本次”“本次及以后”“仅删除本次”“停止重复”

### Implementation for User Story 4

- [x] T086 [US4] 实现 `src/features/tasks/recurrence.ts`（纯函数）：`nextOccurrence(rule, from, dueHasTime)`（算法按 data-model.md「下一次截止时间」1–4 步，月份中不存在的日期取当月最后一天，FR-026）、`encodeWeekdays(days)` / `decodeWeekdays(mask)`，使 T083 通过
- [x] T087 [US4] 扩展 `src/features/tasks/validation.ts`：`recurrence?`（`daily|weekly|monthly`）、`weekdays?`（多值 0–6，`weekly` 时必填且非空）、`monthDay?`（1–31，`monthly` 时必填）、`scope?`（`updateTask` 为 `this|future`，`deleteTask` 为 `this|stop`）；设置了重复规则但没有截止时间 → 校验失败
- [x] T088 [US4] 扩展 `src/features/tasks/actions.ts` 的 `createTask` / `updateTask`：创建 / 更新 `recurrence_rules`（`timezone` 取 `resolveTimeZone()`）；重复任务修改截止时间但缺 `scope` → `needsConfirm: { kind: "recurring-scope" }`；`scope=this` 只改当前实例的截止时间（并重算提醒）；`scope=future` 同时按 data-model「编辑范围」更新规则；只修改规则本身时不询问，直接更新规则；清除截止时间时同时解除重复规则（FR-027，research R6-2）
- [x] T089 [US4] 扩展 `src/features/tasks/actions.ts` 的 `completeTask` / `uncompleteTask`：完成重复实例且规则未停止时，在同一 `db.transaction` 内用 `nextOccurrence(rule, completedAt, dueHasTime)` 插入下一次实例（按 T084 的复制规则，重算 `remind_at`）；`uncompleteTask` 按 data-model「撤销完成重复任务实例」回收或转为普通任务（FR-025、028）
- [x] T090 [US4] 扩展 `src/features/tasks/actions.ts` 的 `deleteTask` / `restoreTask`：重复任务缺 `scope` → `needsConfirm`；`this` 软删除并以删除时刻生成下一次实例；`stop` 软删除并设置 `recurrence_rules.stopped_at`；`restoreTask` 在规则已有其他未完成实例或已停止时把恢复的任务 `recurrence_rule_id` 置空（data-model「生命周期规则」）
- [x] T091 [P] [US4] 新建 `src/components/composer/recurrence-picker.tsx`：button “设置重复”打开 popover，单选“每天”“每周”“每月”；“每周”展开星期多选复选框（周一至周日）；“每月”展开日期 1–31 选择；未设置截止时间时按钮禁用并说明原因
- [x] T092 [US4] 接入重复任务界面：`src/components/composer/composer.tsx` 显示“🔁 每周一 ✕”chip（✕ 为“清除重复”）；`src/components/tasks/task-row.tsx` 对重复任务显示 🔁 图标（带可访问文本“重复任务”）；`src/components/tasks/task-detail-form.tsx` 增加重复设置，修改截止时间后收到 `needsConfirm: recurring-scope` 时用 `ConfirmPanel` 让用户选择“仅本次” / “本次及以后”（只改规则时不弹确认）；任务行与详情页的删除在收到 `needsConfirm` 时选择“仅删除本次” / “停止重复”

**Checkpoint**: US1–US4 均可独立工作；`e2e/recurrence.spec.ts` 三视口通过

---

## Phase 7: User Story 5 - 子任务与进度 (Priority: P5)

**Goal**: 单层子任务的增删改、排序与勾选；父任务显示“已完成数 / 总数 · 百分比”；全部完成时提示但不自动完成；父任务有未完成子任务时完成需确认

**Independent Test**: quickstart「US5」1–4 步：4 个子任务勾选 1 个显示“1/4 · 25%”，调整后实时更新，确认后父子一起完成

### Tests for User Story 5 ⚠️

- [x] T093 [P] [US5] 扩展 `src/features/tasks/validation.test.ts`：子任务 `title` trim 后 1–200 字符；`moveSubtask` 的 `direction` 只接受 `up|down`；`setSubtaskDone` 的 `done` 只接受 `"1"|"0"`
- [x] T094 [P] [US5] 新建 `src/features/tasks/subtasks.integration.test.ts`：`addSubtask` 追加到末尾（`position` 递增），第 101 个返回 `formError`；`moveSubtask` 与相邻项交换 `position`，在首项上移 / 末项下移时不变；`setSubtaskDone` 为幂等操作（同一 `done=1` 提交两次后仍为已完成）、`updateSubtask`、`deleteSubtask` 行为正确；`completeTask` 在有未完成子任务且无 `confirm` 时返回 `needsConfirm: { kind: "complete-with-open-subtasks", count }`，`confirm=1` 后父任务与全部子任务的 `completed_at` 为同一时刻；父任务删除后恢复，子任务及其完成状态一并恢复；`listTasks` 的 `progress` 正确，无子任务时为 `null`
- [x] T095 [P] [US5] 新建 `e2e/subtasks.spec.ts`：按 quickstart「US5」1–4 步，使用“添加子任务”“上移：{标题}”“下移：{标题}”等可访问名称

### Implementation for User Story 5

- [x] T096 [US5] 扩展 `src/features/tasks/validation.ts`：`subtaskTitleSchema`（trim、1–200 字符）、`addSubtaskSchema`（`taskId: z.uuid()` + `title`）、`updateSubtaskSchema`、`moveSubtaskSchema`（`direction: z.enum(["up", "down"])`）、`setSubtaskDoneSchema`（`done: z.enum(["1", "0"])`）；导出 `SUBTASK_MAX = 100`
- [x] T097 [US5] 在 `src/features/tasks/actions.ts` 新增 `addSubtask(taskId, prev, formData)`（追加到末尾，超过 100 个 → `formError`）、`updateSubtask(id, prev, formData)`、`setSubtaskDone(id, formData)`（读取 `done` 为 `"1"|"0"`，设为指定状态，幂等，FR-033）、`deleteSubtask(id)`（物理删除本条）、`moveSubtask(id, formData)`（与相邻项交换 `position`）；父任务不存在或已删除时返回 `formError: "任务不存在或已被删除"`（FR-029）
- [x] T098 [US5] 扩展 `src/features/tasks/actions.ts` 的 `completeTask`：有未完成子任务且无 `confirm=1` → 返回 `needsConfirm: { kind: "complete-with-open-subtasks", count }`；确认后在同一事务内把父任务与全部子任务的 `completed_at` 设为同一时刻（与 US4 的生成下一次实例逻辑共存）（FR-031、032）
- [x] T099 [US5] 扩展 `src/features/tasks/queries.ts`：`listTasks` 用聚合子查询计算每个任务的 `done / total` 并经 `progress()` 得到 `progress`；`getTaskDetail` 返回按 `position` 排序的 `subtasks[{ id, title, done, position }]`
- [x] T100 [P] [US5] 新建 `src/components/tasks/subtask-list.tsx`：列表中每项有复选按钮“标记子任务为已完成：{标题}” / “标记子任务为未完成：{标题}”（`aria-pressed`，表单携带目标状态 `done=1|0`）、可编辑标题、button “上移：{标题}” / “下移：{标题}”（首项禁用上移、末项禁用下移，不使用拖拽，FR-034）、button “删除子任务：{标题}”；底部为“添加子任务”表单（`text-base`）；全部为 `<form action>`，无 JS 可用
- [x] T101 [US5] 接入子任务界面：`src/app/tasks/[id]/page.tsx` 渲染 `SubtaskList`；`src/components/tasks/task-row.tsx` 在 `progress` 非空时显示“1/4 · 25%”；`src/components/tasks/task-detail-form.tsx` 在 100% 且父任务未完成时显示“所有子任务已完成，可以完成此任务”；任务行与详情页的完成操作收到 `needsConfirm: complete-with-open-subtasks` 时用 `ConfirmPanel` 显示“还有 {count} 个子任务未完成，确认后将一并完成”

**Checkpoint**: 全部用户故事均可独立工作

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: 横切的移动端、可访问性、断网、性能检查与收尾

- [x] T102 [P] 新建 `e2e/layout.spec.ts`：在 `/`、`/tasks/[id]`、`/trash`、`/manage` 四个页面调用 `expectNoHorizontalOverflow`（SC-008）；对顶栏、Composer、任务行、侧栏中的可点击元素调用 `expectMinTouchTarget(…, 44)`；只用键盘（Tab / Enter / Space / Esc）打开和关闭侧栏、新建任务、打开筛选并应用
- [x] T103 [P] 新建 `e2e/offline.spec.ts`：`context.setOffline(true)` 后出现“网络不可用，修改不会被保存”横幅；在 Composer 提交时提示“网络不可用，未保存”且输入保留；`setOffline(false)` 后再次提交成功；用 `page.route` 让 `createTask` 请求 `abort()` 模拟请求途中断网 → 显示“保存失败，请检查网络后重试”，点“重试”后标题自动填回且未自动提交，再次提交后列表中只有一条该任务（FR-033）；在任务详情页修改标题后同样模拟请求途中断网，重试后修改后的标题被填回并显示“已恢复未保存的修改”（FR-035）
- [x] T104 [P] 新建 `src/features/tasks/performance.integration.test.ts`：插入 1000 条任务（混合标签、项目、子任务），断言 `listTasks` 在组合筛选 + 关键词搜索下耗时 < 1 秒（SC-003 的服务端部分）
- [x] T105 [P] 更新 `README.md`：功能概览、`APP_TIMEZONE` 环境变量、三个新迁移、测试命令（单元 / 集成 / E2E）
- [x] T106 审查 `src/features/tasks/actions.ts`、`src/features/tags/actions.ts`、`src/features/projects/actions.ts`：每个 action 都有 `// TODO(auth)` 注释、先 Zod 校验全部输入、不返回原始数据库记录、写入后 `revalidatePath("/", "layout")` 与 `after(purgeExpiredTrash)`（宪章 II，contracts/server-actions.md）
- [ ] T107 运行 `pnpm format && pnpm check && pnpm build && pnpm test:e2e`，全部通过；`pnpm build` 不得出现 blocking-route / blocking-prerender-runtime 错误
- [ ] T108 按 `specs/001-task-management/quickstart.md` 在 360×740 视口完成全部手动走查（含无 JS、断网、深色模式、键盘、刘海与 Home 条），记录结果

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：无依赖，可立即开始
- **Foundational（Phase 2）**：依赖 Setup；阻塞所有用户故事。T007 → T008 → T009 → T010 → T011 → T012 必须顺序执行（同一文件 + 迁移顺序）；T024 依赖 T018–T023
- **User Stories（Phase 3–7）**：都依赖 Foundational
- **Polish（Phase 8）**：依赖所有需要交付的用户故事

### User Story Dependencies

- **US1（P1）**：仅依赖 Foundational
- **US2（P2）**：仅依赖 Foundational；在 US1 的 `task-row`、`task-list`、`composer`、`task-detail-form` 上扩展，建议在 US1 之后实施
- **US3（P3）**：依赖 Foundational；同样扩展 US1 的组件与 `actions.ts`
- **US4（P4）**：**依赖 US3**（重复规则要求有截止时间，且复用 `DuePicker`、`endOfLocalDay`、提醒重算）
- **US5（P5）**：依赖 Foundational；`completeTask` 与 US4 修改同一函数，若与 US4 并行需协调
- **共享文件提醒**：`src/features/tasks/{validation,actions,queries}.ts`、`src/components/tasks/task-row.tsx`、`src/components/composer/composer.tsx`、`src/components/tasks/task-detail-form.tsx` 被多个故事修改，跨故事并行时需按故事顺序合并

### Within Each User Story

- 测试先写并确认失败
- validation → queries / actions → 组件 → 页面集成
- 故事完成并通过 Checkpoint 后再进入下一个优先级

### Parallel Opportunities

- Setup：T002–T005 可并行
- Foundational：T013–T022、T025、T026 可在 T012 之后并行（T006 可与 schema 任务并行）
- 每个故事的测试任务（标 [P]）可并行编写
- US2 中 T051、T052、T055、T059、T061、T062 可并行；US3 中 T076–T078 可并行
- Polish：T102–T105 可并行

---

## Parallel Example: User Story 1

```bash
# 并行编写 US1 的测试：
Task: "扩展 src/features/tasks/validation.test.ts（T027）"
Task: "新建 src/features/tasks/actions.integration.test.ts（T028）"
Task: "更新 e2e/tasks.spec.ts（T029）"
Task: "新建 e2e/no-js.spec.ts（T030）"

# 在 T031–T034 完成后并行编写 US1 的组件：
Task: "新建 src/components/composer/composer.tsx 与 composer-slot.tsx（T035）"
Task: "新建 src/components/tasks/task-row.tsx（T036）"
Task: "新建 src/components/tasks/completed-group.tsx（T037）"
Task: "新建 src/components/tasks/task-detail-form.tsx（T041）"
Task: "新建 src/app/trash/page.tsx 与 trash-list.tsx（T043）"
```

## Parallel Example: User Story 2

```bash
Task: "新建 src/features/tags/validation.ts（T051）"
Task: "新建 src/features/projects/validation.ts（T052）"
Task: "新建 src/features/tasks/search.ts（T055）"
Task: "新建 src/components/composer/chip.tsx（T059）"
Task: "新建 src/components/tasks/filter-bar.tsx（T061）"
Task: "新建 src/components/tasks/search-box.tsx（T062）"
```

## Parallel Example: User Story 3

```bash
Task: "新建 src/features/tasks/due-parser.test.ts（T068）"
Task: "新建 src/features/tasks/reminders.integration.test.ts（T070）"
Task: "新建 e2e/due-reminders.spec.ts（T071）"
# T072–T075 完成后：
Task: "新建 src/components/composer/due-picker.tsx（T076）"
Task: "新建 src/components/composer/reminder-picker.tsx（T077）"
Task: "新建 src/components/reminders/reminder-center.tsx（T078）"
```

## Parallel Example: User Story 4 / 5

```bash
Task: "新建 src/features/tasks/recurrence.test.ts（T083）"
Task: "新建 src/features/tasks/recurrence.integration.test.ts（T084）"
Task: "新建 src/features/tasks/subtasks.integration.test.ts（T094）"
Task: "新建 src/components/tasks/subtask-list.tsx（T100）"
```

---

## Implementation Strategy

### MVP First（仅 User Story 1）

1. 完成 Phase 1：Setup
2. 完成 Phase 2：Foundational（数据模型一次到位，避免后续故事反复迁移）
3. 完成 Phase 3：US1
4. **停下验收**：quickstart「US1」与无 JS 走查
5. 可作为 MVP 演示

### Incremental Delivery

1. Setup + Foundational → 新外壳与完整数据模型
2. US1 → 验收 → 演示（MVP）
3. US2 → 验收 → 演示
4. US3 → 验收 → 演示
5. US4（在 US3 之后）→ 验收 → 演示
6. US5 → 验收 → 演示
7. Polish → 合入 `main` 前的完整门禁

---

## Notes

- [P] = 不同文件且无未完成依赖；[Story] 标签用于追溯到 spec.md 的用户故事
- 本任务清单已按 2026-10-31 的澄清结果同步（spec「Clarifications」Session 2026-10-31）：只设日期的任务不能设提醒（T069、T070、T073、T074、T077、T081）；只有修改截止时间时询问重复范围（T084、T088、T092）；无 JS 时相对时间直接保存（T076）；请求途中断网由草稿暂存兜底（T020、T025、T035、T041、T103）；列表行只标出非默认的优先级与状态（T063）。
- 同时修正了 `/speckit-analyze` 发现的任务级问题：子任务完成改为幂等的 `setSubtaskDone`（T094、T097、T100）、输入框非受控（T035、T041）、`endOfLocalDay` 单测（T015）、“已延期”入口移到 US2（T023、T065）、“已完成（N）”随筛选过滤（T037、T049、T057）、SC-003 端到端计时（T050）、过去截止时间的保存前提示（T076）。
- 对 plan 的两处细化：迁移拆为 0001 / 0002 / 0003 三个（T010–T012，保证先回填 `completed_at` 再删除 `completed` 列）；`time.ts` 拆出 server-only 的 `timezone.ts`（T016，避免客户端引用 `env.ts`）
- 每完成一个任务或一组相关任务后提交；在任一 Checkpoint 停下来独立验收该故事
- 不得为了让 CI 通过而跳过、删除或放宽已有测试（宪章 III）
