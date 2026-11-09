---
description: "按天与按周的任务计划与回顾的实现任务清单"
---

# Tasks: 按天与按周的任务计划与回顾

**Input**: Design documents from `/specs/003-daily-weekly-tasks/`

**Prerequisites**: plan.md、spec.md、research.md、data-model.md、contracts/（routes.md、server-actions.md、ui-plan.md）、quickstart.md

**Tests**: 包含测试任务。宪章原则 III 要求「校验规则与纯业务逻辑必须有 Vitest 单元测试」「每个用户故事的主流程必须有 Playwright E2E 测试，覆盖桌面、Android、iOS 三个视口」；research R10 规定了测试范围。每个故事中的测试任务先写，并确认在实现前失败；`pnpm check`、`pnpm build`、`pnpm test:e2e` 是合入门禁。

> **后续调整**：T034 / T039 曾把「今天」「本周」加入侧栏；当前侧栏已移除这两个入口，`/plan` 深链保留。首页新增的「全部 / 今天 / 本周」快捷筛选按 `dueAt` 截止时间过滤，见 `specs/001-task-management/contracts/routes.md`。以下已完成项保留作历史记录。

**Organization**: 任务按用户故事分组，每个故事可独立实现和验收。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行（不同文件，且不依赖未完成的任务）
- **[Story]**: 所属用户故事（US1–US4）
- 描述中均给出确切的文件路径

## Path Conventions

单一 Next.js 全栈项目（见 plan.md「Project Structure」）：`src/app/` 路由、`src/components/` UI、`src/features/<feature>/` 业务逻辑、`src/db/` schema、`drizzle/` 迁移、`e2e/` Playwright、单测与集成测试与源文件同目录（`*.test.ts` / `*.integration.test.ts`）。

## 通用实现约定（每个任务都适用）

- **实施前**先创建并切换到 `003-daily-weekly-tasks` 分支（当前实际为 `main`，见 plan.md「流程提示」），通过 PR 合入 `main`。
- 动手写 Next.js 相关代码前，先读 `node_modules/next/dist/docs/01-app/` 中对应指南（AGENTS.md 要求）：`searchParams` 是 Promise 且属 Request-time API；未缓存读取必须在 `<Suspense>` 内；`"use cache"` 内不得读 `cookies()` / `searchParams`；取当前时间前 `await connection()`；不使用 `export const dynamic/runtime` 段配置。research R6 已注明文档路径。
- 所有 Server Action 遵循 [contracts/server-actions.md](./contracts/server-actions.md)：Zod 校验全部输入 → 写库 → `done()`（`revalidatePath("/", "layout")` + `after(purgeExpiredTrash)`）；保留 `// TODO(auth)`；不返回原始数据库记录；`useActionState` 的 action 用隐藏字段传 id，**不得**与 `.bind` 混用；非法枚举 / uuid 统一 `formError: "请求无效"`。
- 所有 DAL 首行 `import "server-only"`，返回 [data-model.md「读模型」](./data-model.md#读模型返回给客户端的裁剪字段) 的裁剪字段；读模型字段白名单不得扩大。
- URL 参数只由 `planQuerySchema` 解析，与 `listQuerySchema` 完全隔离（FR-024）；链接只用 `plan-url.ts` 的纯函数生成。
- 触控目标 `min-h-11` / `size-11`，输入框 `text-base`（16px），`env(safe-area-inset-*)` / `min-h-dvh`，颜色与字号只用 `globals.css` 语义 token；不新增颜色 token（`src/app/tokens.test.ts` 无需改动）。
- 图标只用 `<Icon>`（`src/components/ui/icon.tsx`）；可访问名称以 [contracts/ui-plan.md](./contracts/ui-plan.md) 为准，标「不变」的名称不得修改；状态不得仅靠颜色表达。
- 每个 Server Action 与查询的改动都不得破坏既有语义：`tasks_one_open_instance_uq`、`generatedFromTaskId` 回收、回收站 30 天、`markRemindersSeen` 不刷新页面、筛选/搜索/排序规则（FR-023）。

---

## Phase 1: Setup（共享基础设施）

**Purpose**: 确认依赖与功能指针、准备 E2E 共用设施

- [x] T001 核对 `package.json` 与 `.specify/feature.json`：确认 `date-fns@^4.4`、`@date-fns/tz@^1.5`、`zod@^4`、`drizzle-orm`、`vitest@^5`、`@playwright/test` 均已安装（plan.md「Complexity Tracking」结论：**零新增运行时依赖**，不得改动 `package.json` / `pnpm-lock.yaml`）；确认 `src/lib/env.ts` 中 `APP_TIMEZONE` 默认 `Asia/Shanghai` 可用，`.specify/feature.json` 的 `feature_directory` 为 `specs/003-daily-weekly-tasks`
- [x] T002 [P] 在 `e2e/helpers.ts` 新增 plan 视图辅助函数：`planUrl({ scope, mode, date })`、`createPlannedTask(page, { date, title })`（走 Composer 的 textbox 与 button「添加任务」）、`setPlanFor(page, title, scope)`；复用既有 `uniqueTitle(testInfo, prefix)`、`expectNoHorizontalOverflow(page)`、`expectMinTouchTarget(locator, 44)`，标题按 project 名隔离三视口
- [x] T003 [P] 在 `e2e/global-setup.ts` 的预热路径数组加入 `/plan?scope=day&mode=plan&date=2026-11-04`、`/plan?scope=week&mode=plan&date=2026-11-02`、`/plan?scope=week&mode=review&date=2026-11-02`，保持每轮两次预热的既有写法（research R10：漏了会导致 Turbopack 首次编译引发导航循环）

---

## Phase 2: Foundational（阻塞所有用户故事）

**Purpose**: 数据模型与迁移、日历/URL/校验纯函数、既有 tasks 侧扩展、只读 DAL 基座、`/plan` 页面外壳与四视图占位

**⚠️ CRITICAL**: 本阶段完成前不得开始任何用户故事

### 数据模型与迁移

- [x] T004 在 `src/db/schema.ts` 的 `tasks` 表新增 `planDay: text("plan_day")`（约束逐字按 data-model.md：「可空，`YYYY-MM-DD` 合法日历日」）与 `planWeek: text("plan_week")`（「可空，`YYYY-MM-DD` 且必须是**周一**」）；新增索引 `tasks_plan_idx (plan_week, plan_day)` 与 `CHECK (plan_day IS NULL OR plan_week IS NOT NULL)`（Drizzle `check()` + `sql\`…\``）；保留既有 `tasks_active_idx`、`tasks_remind_idx`、`tasks_project_idx`、`tasks_one_open_instance_uq`与全部`$inferSelect`/`$inferInsert` 导出；**不新增表**
- [x] T005 运行 `pnpm db:generate` 生成 `drizzle/0004_*.sql`（依赖 T004），人工核对 SQL 含两列、`tasks_plan_idx` 与 CHECK 子句；不得手改已生成的迁移，若不符则改 `src/db/schema.ts` 重新生成
- [x] T006 手写 `drizzle/0006_backfill_plan_dates.sql`（依赖 T005，参照 `drizzle/0002_seed_preset_tags_and_backfill.sql` 先例）并在 `drizzle/meta/_journal.json` 登记 idx 6 条目（按 0002 做法，必要时复制上一版为 `drizzle/meta/0006_snapshot.json`）：对 `due_at IS NOT NULL AND plan_day IS NULL AND plan_week IS NULL` 的存量行，`plan_day = date(due_at / 1000, 'unixepoch', '+8 hours')`，`plan_week` 由该当地日期用 `date(local, '-' || ((CAST(strftime('%w', local) AS INTEGER) + 6) % 7) || ' days')` 推出周一；`WHERE` 保证幂等；无 `due_at` 的行保持 `NULL/NULL`（FR-005）。SQL 注释须写明 research R2 的限制：迁移期拿不到 `tz` cookie，按 `APP_TIMEZONE`（默认 `Asia/Shanghai`，UTC+8 无夏令时）换算，浏览器时区不同时个别旧任务可能偏移一天

### 纯逻辑模块（先写测试，确认失败）

- [x] T007 [P] 新建 `src/features/planning/calendar.test.ts`：覆盖 `toWeekStart("2026-11-04") === "2026-11-02"`、跨年周 `toWeekStart("2027-01-01") === "2026-12-28"`；`localDayRange("2026-03-08", "America/New_York")` 为 23 小时（夏令时）、`localDayRange("2026-11-01", "America/New_York")` 为 25 小时，半开区间 `[start, end)` 边界；`formatLocalDay` 在 `Asia/Shanghai` 与 `America/New_York` 下同一 UTC 毫秒落到不同日历日；`weekBounds` 返回 7 个连续日历日；`groupByLocalDay` 保留计数为 0 的空桶；`reviewStats` 的 `Math.round` 与「`plannedTotal = 0` 时百分比为 `null`」
- [x] T008 实现 `src/features/planning/calendar.ts`（纯函数、不引入 `server-only`）：`toWeekStart`、`formatLocalDay`、`localDayRange`、`weekBounds`、`groupByLocalDay`、`reviewStats`，规则逐条按 [data-model.md「派生计算」](./data-model.md#派生计算纯函数srcfeaturesplanningcalendarts)；日历日之间的加减固定用 `TZDate` 的 `UTC` 构造，"只有 `formatLocalDay` / `localDayRange` / `weekBounds` 使用用户时区"；使 T007 通过
- [x] T009 [P] 新建 `src/features/planning/plan-url.test.ts`：`planHref({scope,mode,date})` 生成的 URL 只含 `scope/mode/date`、不带入 `q/tag/project/priority/status/sort`（FR-024）；`shiftPlanDate("2026-11-30","day",1) === "2026-12-01"`、跨年 `shiftPlanDate("2026-12-31","week",7)` 归一到周一；`todayHref("week")` 不带 `date`；四个视图互相切换时 `date` 保持不变（FR-028）
- [x] T010 实现 `src/features/planning/plan-url.ts`：`planHref`、`shiftPlanDate`、`todayHref`，与 [contracts/routes.md](./contracts/routes.md) 的参数表一致；使 T009 通过
- [x] T011 [P] 新建 `src/features/planning/validation.test.ts`：`planDaySchema` 拒绝 `2026-02-30`、`2026-13-01`、`2026-11-4`；`planWeekSchema` 拒绝非周一 `2026-11-04`、接受 `2026-11-02`；`planScopeSchema` 为 `z.enum(["day", "week", "none"])`；`planQuerySchema` 的「`scope` 默认 `day`、`mode` 默认 `plan`、`date` 为合法日历日」「非法值静默忽略按未设置处理，未知参数丢弃」（`scope=month`、`date=2026-02-30`、`focus=search` 均按缺省）；`taskPlanSchema` 拒绝「`planScope=day` 缺 `planDay`」「`planScope=week` 的 `planWeek` 非周一」「`planScope=none` 却带 `planDay`」
- [x] T012 实现 `src/features/planning/validation.ts`（前后端共用、无 `server-only`）：`planDaySchema`、`planWeekSchema`、`planScopeSchema`、`planQuerySchema`、`taskPlanSchema`；不变式逐字按 data-model.md：`plan_day` 非空时 `plan_week = toWeekStart(plan_day)`，`plan_day` 与 `NULL` 的 `plan_week` 组合非法；不接受客户端直接传 `plan_day` + `plan_week` 组合；使 T011 通过

### 既有 tasks 侧扩展

- [x] T013 改写 `src/features/tasks/validation.ts` 并扩展 `src/features/tasks/validation.test.ts`：在 `createTaskSchema` / `updateTaskSchema` 增加计划字段，引用 T012 的 schema；语义逐字按 [contracts/server-actions.md](./contracts/server-actions.md)：「`createTask` 未提供计划字段且有 `due_at` → 按 `tz` 派生 `plan_day` + `plan_week`；无 `due_at` → 两列 `NULL`」「`updateTask` 计划字段缺省表示不修改」；测试覆盖 `planScope=none`、非法组合被拒、既有 `requestId: z.uuid()` 与 `title`「trim 后 1–200 字符」不受影响
- [x] T014 改写 `src/features/tasks/actions.ts`（依赖 T013）：`createTask` 插入时写入 `plan_day` / `plan_week`，FR-004 派生用 `formatLocalDay(dueAt, await resolveTimeZone())` + `toWeekStart()`；`updateTask` 支持计划字段但「与 `resolveSchedule()` 的截止时间链路分别处理，互不触发」——计划字段不得触发 `remind_at` 重算、`reminder_seen_at` 清空或重复规则 `scope` 确认（FR-003）；保留 `requestId` 幂等、`FormState` 回填、过去截止时间 `warning`、`done()` 与 `// TODO(auth)`
- [x] T015 改写 `src/features/tasks/queries.ts`：新增具名导出 `listColumns` 与 `enrich` 供 `src/features/planning/queries.ts` 复用（不重构、不移动既有函数）；`TaskDetail` 读模型增加 `planDay` / `planWeek`；保持 `await connection()`、`server-only`、裁剪字段白名单与 `enrich()` 批量 `inArray` 补齐不变
- [x] T016 改写 `src/features/tasks/recurring.ts` 的 `spawnNextInstance` 复制白名单，显式把新实例的 `planDay` / `planWeek` 置为 `NULL`（research R7：不继承、不按 `due_at` 重算，避免与 FR-003 冲突）；在 `src/features/tasks/recurrence.integration.test.ts` 增加断言：完成重复任务后新实例两列均为 `NULL`、原实例计划列不变，且 `tasks_one_open_instance_uq` 与 `generatedFromTaskId` 回收行为不变
- [x] T017 新建 `src/features/planning/queries.ts`（`import "server-only"`，依赖 T015）：定义并导出 `PlanTaskItem`（复用 `TaskListItem` + `planDay` / `planWeek` / `completedAtLabel?`）、`DayPlanData`、`WeekPlanData`、`DayReviewData`、`WeekReviewData` 类型（字段逐字按 [data-model.md「读模型」](./data-model.md#读模型返回给客户端的裁剪字段)）；实现共享基座 `planRows(where)`：先 `await connection()`、用 `listColumns` + `enrich` 批量补齐标签/进度、条件恒带 `deleted_at IS NULL`；导出 `resolveTimeZone()` 包装供各故事查询使用。**四个视图查询函数由各自故事添加**，本任务不实现

### `/plan` 页面外壳与占位

- [x] T018 [P] 在 `src/components/ui/icon.tsx` 的 `PATHS` 新增 `chevron-left` 与 `calendar-range` 两个图标名（SVG path 数据，`strokeWidth 1.75`，与既有 `chevron-right` 成对）；不得引入字符箭头，`src/components/glyph-audit.test.ts` 须通过
- [x] T019 [P] 新建 `src/components/planning/plan-header.tsx` 与 `src/components/planning/plan-nav.tsx`：按 [contracts/ui-plan.md](./contracts/ui-plan.md) 的可访问名称实现 `h1`（`2026年11月4日 周三` 或 `2026年11月2日 - 11月8日`，日期/星期由服务端按 `tz` 格式化）、link「计划」/「回顾」、link「按天查看」/「按周查看」、link「上一天」/「下一天」/「上一周」/「下一周」/「回到今天」/「回到本周」、`size-11` 图标按钮，以及 `<form method="get" action="/plan">` 的 label「跳转到日期」+ button「跳转」（隐藏 `scope`/`mode`）；当前项 `aria-current="page"` + `bg-selected` + 字重三者同时；所有链接由 `plan-url.ts` 生成
- [x] T020 [P] 新建 `src/components/planning/plan-skeleton.tsx`：与首屏同高的静态占位标题、4 行等高占位块、`aria-busy="true"`，避免 CLS（research R6 / 002 R9）
- [x] T021 [P] 新建 `src/components/planning/plan-view.tsx`：纯 switch 分发器，按 `scope`/`mode` 渲染 `DayPlan` / `WeekPlan` / `DayReview` / `WeekReview`，把 `{ date, tz }` 传给各组件；自身不取数据（各视图组件为 async server component，自行调用查询）
- [x] T022 [P] 新建 `src/components/planning/day-plan.tsx`、`week-plan.tsx`、`day-review.tsx`、`week-review.tsx` 四个最小占位（async server component，渲染 `EmptyState` 占位 + `aria-busy`），供 T021 / T023 引用；各故事随后把对应文件替换为完整实现
- [x] T023 新建 `src/app/plan/page.tsx`（依赖 T019–T022）：同步壳 + 静态 `metadata: { title: "计划与回顾" }`；`<Suspense fallback={<PlanSkeleton />}>` 内的 async `PlanContent` 先 `await searchParams`（`PageProps<"/plan">`）、`planQuerySchema.parse()`、`await connection()` 后 `Date.now()` 与 `resolveTimeZone()` 计算缺省「今天」（首访回退 `APP_TIMEZONE`）、渲染 `PlanHeader` + `PlanView`；第二个 `<Suspense>` 渲染 `ComposerSlot`；`max-w-3xl` 内容列、`min-h-dvh`、safe-area；不使用段配置
- [x] T024 新建 `src/features/planning/planning.integration.test.ts`：沿用 `src/test/db.ts` 临时库 + 全部迁移 + `src/test/next-mocks.ts`（含 `cookieStore.tz`）与 `src/test/integration.ts` 的 `fd()`；自行构造 legacy 行（`resetTestDb()` 不会重放 `0006` 回填语句），断言回填后 `plan_day` 为原 `due_at` 在 `Asia/Shanghai` 的当地日期、`plan_week` 为该周周一、无 `due_at` 的行仍为 `NULL/NULL`、回填幂等；断言 `CHECK (plan_day IS NULL OR plan_week IS NOT NULL)` 生效

**Checkpoint**: `pnpm db:generate && pnpm db:migrate && pnpm check && pnpm build` 通过（不得出现 blocking-route）；`/plan` 四个 URL 均 200 且显示占位；既有 14 个 E2E spec 未受影响

---

## Phase 3: User Story 1 - 按天制定任务 (Priority: P1) 🎯 MVP

**Goal**: 在「今天」或任意日期直接创建任务、看到当天清单与完成状态，任务归属某一天且与截止时间相互独立

**Independent Test**: 打开 `/plan?scope=day&mode=plan&date=2026-11-04` → 创建一条任务 → 切到 11月5日再创建一条 → 返回 11月4日，确认两条任务分别只出现在各自日期；完成状态可见（quickstart「US1」步骤 1–7）

### Tests for User Story 1 ⚠️

> 先写这些测试，确认它们在实现前失败

- [x] T025 [P] [US1] 扩展 `src/features/planning/planning.integration.test.ts`：`getDayPlan(day, tz)` 只返回 `plan_week = 周一 AND plan_day = day AND deleted_at IS NULL` 的任务；`createTask` 传 `planScope=day` 写入两列且 `plan_week = toWeekStart(plan_day)`；FR-004 未给计划字段但设了 `due_at` 时按当地日期派生；`planScope=none` 两列 `NULL`；`updateTask` 改 `due_at` 后计划列不变（FR-003）；`planQuerySchema` 不接受 `q` / `tag` 参数（FR-024）
- [x] T026 [P] [US1] 新建 `src/features/planning/actions.integration.test.ts`：`setTaskPlan` 的四种合法组合与三种非法组合（逐字按 [contracts/server-actions.md](./contracts/server-actions.md) 的写入语义表）；任务不存在 / 已软删除 → `formError: "任务不存在或已被删除"`；非法 uuid → `formError: "请求无效"`；成功时 `revalidatePath("/", "layout")` 与 `after(purgeExpiredTrash)` 被调用；改到下周后原周不再返回该任务；「待安排」任务跨周不顺延（FR-014）
- [x] T027 [P] [US1] 新建 `e2e/plan-day.spec.ts`：覆盖 US1 七个验收场景——空状态与「添加任务」入口、创建只出现在所选日、空白标题被拒且输入保留、计划日期与截止时间在详情页分别显示且互不影响、上一天/下一天/跳转/回到今天、已完成与未完成可区分、完成后立即更新；用显式 `date=` 保证确定性，三视口由 Playwright 配置覆盖

### Implementation for User Story 1

- [x] T028 [US1] 在 `src/features/planning/queries.ts` 新增 `getDayPlan(day, tz)`：用 `toWeekStart(day)` 同时约束 `plan_week` 与 `plan_day`（命中 `tasks_plan_idx` 前缀），返回 `DayPlanData { day, weekdayLabel, tasks: PlanTaskItem[], total }`；复用 T017 的 `planRows` 与 `enrich`
- [x] T029 [US1] 新建 `src/features/planning/actions.ts`（`"use server"`）：实现 `setTaskPlan(prev, formData)`，字段 `id`(uuid 隐藏字段)、`planScope`、`planDay?`、`planWeek?`、`returnDate?`；`taskPlanSchema` 全量校验 → 确认任务存在且 `deleted_at IS NULL` → 只更新 `plan_day` / `plan_week` 与 `updated_at` → `done()`；返回 `FormState<PlanFormValues>`，失败回填 `values` / `fieldErrors`；不 `redirect()`；不做自动顺延
- [x] T030 [P] [US1] 改写 `src/components/composer/composer.tsx` 与 `src/components/composer/composer-slot.tsx`，并在 `src/app/plan/page.tsx` 给 `ComposerSlot` 传入 `plan`：新增可选 `plan` prop，注入 `planScope` / `planDay` / `planWeek` 三个 hidden `defaultValue` 字段（非受控，水合前提交也带完整值），占位文案改为「添加到 11月4日…」；`requestId`、`useFormDraft`、`useOfflineGuard`、工具按钮、错误 `role="alert"` 聚合与「添加任务」按钮全部保持既有行为（FR-008、FR-026）
- [x] T031 [P] [US1] 新建 `src/components/planning/plan-task-row.tsx`：包裹既有 `TaskRow`，追加 `<form action={setTaskPlan}>`，含 combobox「计划归属：{标题}」（选项「无计划」「本周待安排」「周一 11月2日」… 按当前所看周生成）与 button「保存计划：{标题}」，两者 `min-h-11`；无 JS 时选完点保存即可提交；不得改动 `TaskRow` 的完成/删除逻辑
- [x] T032 [US1] 把 `src/components/planning/day-plan.tsx` 的占位替换为完整实现（依赖 T028、T031）：async server component 调用 `getDayPlan`，渲染 `h1` 标题下的任务清单（`ul aria-label="…的任务"`）、`PlanTaskRow` 列表、空状态「这一天还没有任务」+ link「添加任务」/「回到今天」（FR-007、FR-022），当天已完成与未完成均显示且不只靠颜色区分
- [x] T033 [P] [US1] 改写 `src/components/tasks/task-detail-form.tsx`：显示 `planDay` / `planWeek` 两个独立值，并用同一个计划字段 `select` 支持 `updateTask` 修改（US1 场景 4：与截止时间分别显示、修改其一不影响另一）；保持 `useActionState`、`useFormDraft`、`useOfflineGuard` 与「保存」按钮不变
- [x] T034 [US1] 在 `src/components/shell/sidebar.tsx` 的 `NAV` 新增 link「今天」（`calendar` 图标，`/plan?scope=day&mode=plan`），走既有 `NavLink` / `StaticNavLink` 以获得 `aria-current="page"`；静态 fallback 同步（ui-plan.md）

**Checkpoint**: US1 可独立演示（MVP）；quickstart「US1」1–7 步通过；`pnpm check` 与 `pnpm test:e2e -g "plan-day"` 三视口通过

---

## Phase 4: User Story 2 - 按周制定任务 (Priority: P2)

**Goal**: 一屏看到周一到周日七天的安排，可给任意一天或「待安排」创建任务，并能在天与待安排、周与周之间调整

**Independent Test**: 打开本周周计划 → 给周三添加任务 → 添加「待安排」任务 → 安排到周五再移回 → 切到下一周确认不顺延（quickstart「US2」步骤 1–7）

### Tests for User Story 2 ⚠️

> 先写这些测试，确认它们在实现前失败

- [x] T035 [P] [US2] 扩展 `src/features/planning/planning.integration.test.ts`：`getWeekPlan(monday, tz)` 返回 7 个日期分组（含 0 的日期）与 `unassigned` 列表；`plan_day IS NULL AND plan_week = 周一` 的任务只进「待安排」；把任务从周三改到下周周一时本周不再返回；跨周查询时「待安排」任务仍留在原周（FR-014）；`setTaskPlan` 在「某一天」与「待安排」之间双向切换后两列取值符合 data-model.md 的四种合法组合
- [x] T036 [P] [US2] 新建 `e2e/plan-week.spec.ts`：覆盖 US2 七个验收场景——完整范围标题与 7 天（空日期显示空状态）、给周三创建同时出现在日视图、创建「待安排」、双向调整、改到下周后属性不变、切换周不自动顺延、360px 纵向堆叠且无横向滚动；三视口覆盖

### Implementation for User Story 2

- [x] T037 [US2] 在 `src/features/planning/queries.ts` 新增 `getWeekPlan(monday, tz)`：一条 `plan_week = monday AND deleted_at IS NULL` 查询取出全周任务，用 `weekBounds` 的 7 个日历日在 JS 里按 `plan_day` 分组（含 0 的日期），`plan_day IS NULL` 的归入 `unassigned`；返回 `WeekPlanData { monday, sunday, rangeLabel, days: { day, weekdayLabel, tasks, total }[7], unassigned, unassignedTotal }`
- [x] T038 [US2] 把 `src/components/planning/week-plan.tsx` 的占位替换为完整实现（依赖 T037、T031）：`rangeLabel` 含年份；所有宽度纵向堆叠 7 个分组（"无横向滚动"），顶部 7 格紧凑分布条（list「本周每日任务数」，每格 link「跳到周三（2 条）」），「待安排（N）」分组置于 7 天之后；空日期显示「没有任务」；复用 `PlanTaskRow`
- [x] T039 [P] [US2] 在 `src/components/shell/sidebar.tsx` 的 `NAV` 新增 link「本周」（`calendar-range` 图标，`/plan?scope=week&mode=plan`），与 T034 的「今天」并列；静态 fallback 同步

**Checkpoint**: US1 + US2 均可独立演示；quickstart「US2」1–7 步通过；`pnpm test:e2e -g "plan-day|plan-week"` 三视口通过

---

## Phase 5: User Story 3 - 查看每天完成的任务 (Priority: P3)

**Goal**: 按完成时间查看某天完成的任务清单、完成时刻与总数，撤销完成/回收站/重复实例均正确反映

**Independent Test**: 在两天分别完成任务 → 打开这两天日回顾核对清单、完成时刻与总数 → 撤销其中一条确认消失（quickstart「US3」步骤 1–6）

### Tests for User Story 3 ⚠️

> 先写这些测试，确认它们在实现前失败

- [x] T040 [P] [US3] 扩展 `src/features/planning/planning.integration.test.ts`：`getDayReview` 只认 `completed_at IS NOT NULL AND deleted_at IS NULL`（FR-015），按 `localDayRange` 的 UTC 半开区间过滤，`ORDER BY completed_at ASC`；计划今天但明天才完成的任务只出现在明天回顾；`uncompleteTask` 清空 `completed_at` 后从回顾移除、再次完成按新时刻计入（FR-019）；软删除不计入、恢复后按保留的 `completed_at` 重新计入（FR-020）；重复任务每个已完成实例分别计入；子任务完成不计入
- [x] T041 [P] [US3] 新建 `e2e/plan-review.spec.ts`：覆盖 US3 六个验收场景——清单按完成时刻从早到晚 + 「共完成 N 条」、跨日完成只出现在完成日、撤销完成、删除进回收站/恢复、空状态、重复实例分别计入；固定时刻由 T040 的集成测试直接写 `completed_at` 覆盖，E2E 用真实时刻验证排序与归集（research R10）；三视口覆盖

### Implementation for User Story 3

- [x] T042 [US3] 在 `src/features/planning/queries.ts` 新增 `getDayReview(day, tz)`：`completedAt >= localDayRange(day,tz).start AND completedAt < .end AND deletedAt IS NULL`，按 `completed_at ASC`；返回 `DayReviewData { day, weekdayLabel, tasks: PlanTaskItem[], completedTotal }`；任务行的 `completedAtLabel` 由服务端按 `tz` 格式化（避免水合不一致）
- [x] T043 [US3] 把 `src/components/planning/day-review.tsx` 的占位替换为完整实现（依赖 T042、T044）：渲染「共完成 2 条」统计、按完成时刻从早到晚的清单（每条显示「09:20 完成」文字）、空状态「这一天还没有完成的任务」+ link「回到今天」；复用 `PlanTaskRow` 完成/撤销操作使 FR-021 立即更新
- [x] T044 [P] [US3] 在 `src/components/tasks/task-row.tsx` 增加**可选** `completedAtLabel?: string` prop：传入时显示文字完成时刻，不传时行为与现在完全一致（research R9）；不得改动完成/删除按钮的可访问名称

**Checkpoint**: US1–US3 均可独立演示；quickstart「US3」1–6 步通过；`pnpm test:e2e -g "plan-day|plan-week|plan-review"` 三视口通过

---

## Phase 6: User Story 4 - 查看每周完成的任务 (Priority: P4)

**Goal**: 汇总本周完成总数、7 天每日分布、按天分组清单与「计划完成」比例，两个口径分别标注

**Independent Test**: 构造一周内多天完成的任务与部分未完成计划任务 → 打开周回顾逐项核对总数、分布、清单与比例 → 点击某天跳转到日回顾核对数据一致（quickstart「US4」步骤 1–5）

### Tests for User Story 4 ⚠️

> 先写这些测试，确认它们在实现前失败

- [x] T045 [P] [US4] 扩展 `src/features/planning/planning.integration.test.ts`：`getWeekReview` 一条范围查询 + `groupByLocalDay` 得到 7 天分布（含 0）；`completedTotal`（按完成时间落在本周）与 `plannedTotal`（`plan_week = 周一 AND deleted_at IS NULL`）、`plannedDone`（其中 `completed_at` 非空）三者口径不同；`percent = Math.round(plannedDone / plannedTotal * 100)`，`plannedTotal = 0` 时百分比为 `null`；归属本周但上周提前完成的任务计入 `plannedDone`、不计入 `completedTotal`（FR-017、US4 场景 2/3）
- [x] T046 [P] [US4] 扩展 `e2e/plan-review.spec.ts` 增加 US4 五个验收场景：「共完成 3 条」与每日分布 `2、0、1、0、0、0、0`、两个口径分别标注、「计划完成 3/4 · 75%」、点击某天跳转日回顾且数据一致、切换上一周/下一周全部重算；三视口覆盖

### Implementation for User Story 4

- [x] T047 [US4] 在 `src/features/planning/queries.ts` 新增 `getWeekReview(monday, tz)`：用 `weekBounds` 的一条 `completedAt >= start AND completedAt < end AND deletedAt IS NULL` 查询 + `formatLocalDay` 分组，`reviewStats` 计算 `plannedTotal` / `plannedDone` / `percent`；返回 `WeekReviewData { monday, sunday, rangeLabel, days, completedTotal, plannedTotal, plannedDone, percent }`
- [x] T048 [US4] 把 `src/components/planning/week-review.tsx` 的占位替换为完整实现（依赖 T047）：顶部「共完成 N 条」与「计划完成 3/4 · 75%」分别标注且口径说明可见；7 格分布条（含 0 的日期，每格 link「跳到周三（2 条）」跳到日回顾且保持 `date`，FR-028）；按天分组清单显示完成时刻；`percent === null` 时不显示百分比；空周显示明确空状态

**Checkpoint**: 四个用户故事全部可独立演示；quickstart「US4」1–5 步通过；`pnpm check` 通过

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 无 JS、布局/视觉守护、性能、文档与全量门禁

- [x] T049 [P] 新建 `e2e/plan-no-js.spec.ts`：用 `page.route` 拦截脚本请求使页面不水合（不用 `javaScriptEnabled: false`，原因见 001 research R13），验证在 `/plan` 下创建任务、标记完成、用 combobox「计划归属：{标题}」+ button「保存计划：{标题}」调整归属、用 `<form method="get">` 的 button「跳转」切换日期全部可用；校验失败保留输入（FR-026、宪章 IV）
- [x] T050 [P] 新建 `e2e/plan-layout.spec.ts`：把 `/plan` 四个视图 URL 加入 360px 无横向滚动、所有可点击元素 ≥ 44×44px、输入框 `text-base`、纯键盘完成主流程、浅色/深色 axe 无 serious/critical 违规的检查；三视口覆盖
- [x] T051 [P] 在 `e2e/visual.spec.ts` 的 `pagesToVisit` 加入 `/plan?scope=day&mode=plan&date=2026-11-04` 与 `/plan?scope=week&mode=review&date=2026-11-02`，让渲染后文本节点的字符图标扫描与 axe 覆盖新视图；确认 `src/components/glyph-audit.test.ts` 仍通过
- [x] T052 [P] 在 `e2e/layout.spec.ts` 的无横向滚动路径列表加入 `/plan` 四个视图 URL；确认既有 14 个 spec 语义未改、未跳过（SC-006、FR-023）
- [x] T053 [P] 更新 `README.md` 的「功能」「目录结构」两节：加入日/周计划与回顾、`/plan` 路由、`src/features/planning/`、`src/components/planning/` 与两个新图标；不改写既有技术栈表格
- [x] T054 [P] 在 `src/features/planning/planning.integration.test.ts` 增加性能断言：按 `src/features/tasks/performance.integration.test.ts` 的方式造 1000 条跨 90 天的任务，四个视图查询各 < 1 秒（SC-003）
- [x] T055 按 `specs/003-daily-weekly-tasks/quickstart.md` 执行全量验证与门禁：`pnpm check`、`pnpm build`（不得出现 blocking-route / blocking-prerender-runtime）、`pnpm test:e2e`（三视口 + `isolated` 项目）；完成「横切检查」表（无 JS、断网、键盘/读屏、360px、深色、图标守护、参数隔离、跨年周 `date=2026-12-30`、时区切换、存量回填抽查、既有流程回归、1000 条性能）与「已知限制抽查」；核对 SC-001…SC-007

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：无依赖，可立即开始
- **Foundational（Phase 2）**：依赖 Setup；**阻塞所有用户故事**。T004 → T005 → T006 必须顺序执行（同一 schema + 迁移顺序）；T007–T012 为纯逻辑，可在 T006 之后并行；T013 → T014 → T015 → T016 → T017 顺序执行（共享 `src/features/tasks/` 与 `planning/queries.ts`）；T019–T022 可并行，T023 依赖它们
- **User Stories（Phase 3–6）**：都依赖 Foundational；建议按 P1 → P2 → P3 → P4 顺序实施
- **Polish（Phase 7）**：依赖四个故事全部完成

### User Story Dependencies

- **US1（P1）**：仅依赖 Foundational；无其它故事依赖
- **US2（P2）**：依赖 Foundational + **US1 的产物**（`setTaskPlan`、`PlanTaskRow`、`Composer` 的 `plan` prop、`/plan` 页面），建议 US1 之后实施
- **US3（P3）**：依赖 Foundational + US1 的 `/plan` 页面与 `PlanTaskRow`；与 US2 无功能依赖，但共享 `src/features/planning/queries.ts`
- **US4（P4）**：依赖 Foundational + **US3**（共用 `src/features/planning/planning.integration.test.ts` 与 `e2e/plan-review.spec.ts`），且 `reviewStats` 已由 Foundational T008 提供
- **共享文件提醒**：`src/features/planning/queries.ts`（T017/T028/T037/T042/T047）、`src/features/planning/planning.integration.test.ts`（T024/T025/T035/T040/T045/T054）、`e2e/plan-review.spec.ts`（T041/T046）、`src/components/shell/sidebar.tsx`（T034/T039）、`src/app/plan/page.tsx`（T023/T030）被多个阶段修改；跨故事并行时须按故事顺序合并，不建议多人同时改同一文件

### Within Each User Story

- 测试先写并确认失败（宪章 III）
- 查询函数 → action / 组件 → 页面集成 → E2E
- 故事通过自己的 Checkpoint 后再进入下一个优先级

### Parallel Opportunities

- Setup：T002、T003 可并行
- Foundational：T007、T009、T011 三个测试任务可并行；T018–T022 五个 UI 占位任务可并行（不同文件）
- US1：T025、T026、T027 三个测试任务可并行；T030、T031、T033、T034 四个组件任务可并行
- US2：T035、T036 可并行；T038、T039 可并行
- US3：T040、T041 可并行；T043、T044 可并行
- US4：T045、T046 可并行
- Polish：T049–T054 可并行

---

## Parallel Example: User Story 1

```bash
# 并行编写 US1 的测试（先确认失败）：
Task: "扩展 src/features/planning/planning.integration.test.ts（T025）"
Task: "新建 src/features/planning/actions.integration.test.ts（T026）"
Task: "新建 e2e/plan-day.spec.ts（T027）"

# T028、T029 完成后，并行编写互不冲突的组件：
Task: "改写 composer.tsx / composer-slot.tsx 并给 /plan 传 plan（T030）"
Task: "新建 src/components/planning/plan-task-row.tsx（T031）"
Task: "改写 src/components/tasks/task-detail-form.tsx（T033）"
Task: "在 sidebar.tsx 加「今天」（T034）"
```

## Parallel Example: User Story 2

```bash
Task: "扩展 planning.integration.test.ts 的周计划断言（T035）"
Task: "新建 e2e/plan-week.spec.ts（T036）"
# T037 完成后：
Task: "实现 week-plan.tsx（T038）"
Task: "在 sidebar.tsx 加「本周」（T039）"
```

## Parallel Example: User Story 3

```bash
Task: "扩展 planning.integration.test.ts 的日回顾断言（T040）"
Task: "新建 e2e/plan-review.spec.ts（T041）"
# T042 完成后：
Task: "实现 day-review.tsx（T043）"
Task: "给 TaskRow 增加 completedAtLabel（T044）"
```

## Parallel Example: User Story 4

```bash
Task: "扩展 planning.integration.test.ts 的周回顾统计断言（T045）"
Task: "扩展 e2e/plan-review.spec.ts 的 US4 用例（T046）"
```

---

## Implementation Strategy

### MVP First（仅 User Story 1）

1. 完成 Phase 1：Setup
2. 完成 Phase 2：Foundational（数据模型一次到位，四个视图先放占位，避免后续故事反复迁移）
3. 完成 Phase 3：US1（日计划 + 创建 + 调整归属 + 「今天」入口）
4. **停下验收**：quickstart「US1」1–7 步 + `pnpm test:e2e -g "plan-day"` 三视口
5. 可作为 MVP 演示；此时「本周」侧栏入口尚未加入，周/回顾视图仍为占位

### Incremental Delivery

1. Setup + Foundational → 数据模型、`/plan` 外壳与占位可用
2. US1 → 验收 → 演示（MVP）
3. US2 → 验收 → 演示（周计划 + 「本周」入口）
4. US3 → 验收 → 演示（日回顾）
5. US4 → 验收 → 演示（周回顾 + 统计）
6. Polish → 无 JS、布局/视觉守护、性能、文档与全量门禁 → 通过 PR 合入 `main`

### Parallel Team Strategy

多人协作时先共同完成 Setup + Foundational；之后按 `src/features/planning/queries.ts`、`planning.integration.test.ts`、`sidebar.tsx` 的共享冲突风险，**建议串行按 US1 → US2 → US3 → US4 推进**；只有纯组件与测试任务可按上面「Parallel Opportunities」并行。

---

## Notes

- [P] 任务 = 不同文件、且不依赖未完成任务
- [Story] 标签用于追溯用户故事；Setup / Foundational / Polish 不带标签
- 每个故事应能独立完成与验收；测试先写并确认失败
- 每个任务或逻辑组完成后提交一次；每个 Checkpoint 停下独立验证
- 避免：含糊描述、同一文件并行冲突、跨故事依赖破坏独立性
- 已知限制（research R2）：`0006` 回填按 `APP_TIMEZONE` 换算，浏览器时区不同时个别存量任务可能偏移一天，用户可用 FR-009 调整；新任务不受影响

## 实施记录（与设计文档的偏差）

- **迁移拆成三份**：drizzle-kit 在「加列 + CHECK」一次生成时会走 SQLite 表重建，而 `INSERT … SELECT` 引用了旧表尚不存在的 `plan_day`/`plan_week`，执行会报 no such column。按 T005「改 schema 重新生成」拆为 `0004`（加列/索引）、`0005`（重新加入 `check()` 后生成的表重建）、`0006`（手写回填）。
- **`planChoice` 表单传输字段**：UI 用单个 `<select>` 承载「无计划 / 本周待安排 / 周X M月D日」，无 JS 也能提交；`setTaskPlan`、`createTask`、`updateTask` 先把它展开成契约里的 `planScope`/`planDay`/`planWeek` 再校验，详见 [contracts/server-actions.md](./contracts/server-actions.md)。
- **周视图所有宽度纵向堆叠**：7 列网格下每列不足以容纳任务行的「调整计划归属」表单，且会牺牲 360px 无横向滚动；顶部紧凑分布条承担「一眼看全周」。已同步 contracts/ui-plan.md 与 research R5。
- **`planDaySchema` 改用纯算术校验**：`new TZDate(0, "UTC")` 在 `cacheComponents` 预渲染中被判定为不稳定值（`blocking-prerender-current-time`），改为含闰年规则的纯算术；`PlanContent` 同时把 `await connection()` 提到解析参数之前。
- **`resolveTimeZone()` 增加回退兜底**：Next.js 16.4.3 在 Server Action 返回校验错误后的整页重渲染（无 JS 的空白标题提交）中，`cookies()` 会抛 InvariantError；catch 后回退 `APP_TIMEZONE`，与首访（`tz` cookie 尚未写入）行为一致。
- **新增的辅助文件**（不在 plan.md 目录树中）：`src/features/planning/format.ts`、`src/components/planning/types.ts`、`plan-sections.tsx`、`src/features/planning/actions.integration.test.ts`、`performance.integration.test.ts`。
- **E2E 稳定性**：预置 `tz` cookie（`e2e/helpers.ts` 的 `planStorageState`）避免 `TimezoneSync` 的 `router.refresh()` 与 `page.goto` 抢导航；隔离周按 `testInfo.retry` 偏移，保证重试不污染「计划完成 x/y」的分母；WebKit 下 `<select>` 用显式 `h-11` 保证 44×44px 触控目标；连续完成后显式等待服务端状态再继续下一步。

- **门禁结果**：`pnpm format:check`、`pnpm check`（27 个测试文件 / 329 个用例）、`pnpm build`（`/plan` 为 Partial Prerender，无 blocking-route）、`pnpm test:e2e`（desktop-chrome / Pixel 7 / iPhone 15 / isolated，214 passed、0 failed）全部通过。
