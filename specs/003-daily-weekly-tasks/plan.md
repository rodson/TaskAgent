# Implementation Plan: 按天与按周的任务计划与回顾

**Branch**: `003-daily-weekly-tasks` | **Date**: 2026-11-04 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-daily-weekly-tasks/spec.md`

> **后续调整**：侧栏「今天」「本周」入口已移除；`/plan` 深链保留。首页新增按截止时间的 `due` 快捷筛选，计划归属语义不变。以下文件树保留当期实现记录。

## Summary

在现有任务上新增「计划归属」——每个任务可归属某一天、某一周但不指定日期，或完全没有计划——并围绕它提供单一 `/plan` 路由下的四个视图：日计划、周计划、日回顾、周回顾。计划视图按「用户主动安排在哪天做」归集，回顾视图按现有的 `completed_at`（完成时间）归集，两者互不影响；计划归属与截止时间彼此独立，不复用也不改写 `due_at` 语义。

技术上沿用现有栈，不新增运行时依赖：日历运算复用已有的 `date-fns` + `@date-fns/tz`，本地日历日用 `YYYY-MM-DD` 字符串列存储以避免时区漂移；Drizzle 新增 2 列 + 1 个索引，另用一份手写回填迁移处理存量任务。读取沿用「不缓存 + `<Suspense>`」策略，写操作沿用 `createTask`/`completeTask`/`uncompleteTask` 等既有 Server Action 并扩展字段，失败沿用 `FormState` 回填与 `revalidatePath("/", "layout")` 整体刷新。核心表单与日期导航全部基于 `<Link>` / `<form>`，无 JS 可用。

## Technical Context

**Language/Version**: TypeScript 5（strict），Node.js ≥ 22

**Primary Dependencies**: Next.js 16.4.3（App Router，`cacheComponents`、`partialPrefetching` 已开启）、React 19.3、Tailwind CSS v4、Drizzle ORM 0.45、Zod 4、date-fns 4 + @date-fns/tz 1.5（已有，复用）；**本功能不新增运行时依赖**（宪章 V）

**Storage**: libSQL（本地 SQLite `data/local.db`；生产 Turso，但本期不部署公网），Drizzle 迁移；`tasks` 表新增 `plan_day`、`plan_week` 两列与 `tasks_plan_idx` 索引，**不新增表**；新增 `0004`/`0005` 两个生成迁移与 `0006` 手写回填迁移

**Testing**: Vitest 5（纯函数单测 + 临时 libSQL 集成测试，沿用 `src/test/db.ts` 与 `next-mocks.ts`）、Playwright 1.64（desktop-chrome / Pixel 7 / iPhone 15 三视口，含拦截脚本的「未水合」用例）；`glyph-audit.test.ts` 与 `tokens.test.ts` 为既有守护测试

**Target Platform**: 移动端浏览器优先（iOS Safari 17+、Android Chromium 114+），兼顾桌面；可添加到主屏幕的 PWA（本期 manifest 不变）

**Project Type**: Web 应用（单一 Next.js 全栈项目）

**Performance Goals**: 1000 条任务、跨 90 天下，切换日期或周后清单与统计数字 1 秒内呈现（SC-003）；在指定日期添加任务 ≤ 15 秒、切换任意日期 ≤ 2 次操作（SC-001）

**Constraints**: 必须联网、断网明确提示且保留输入；360px 起无横向滚动、触控 ≥ 44px、输入 ≥ 16px、safe-area / `dvh`、浅色深色双主题；核心操作无 JS 可用；日／周视图的 URL 参数与首页 `listQuerySchema` **完全隔离**（FR-024）；无计划归属的任务仍出现在既有全部视图中（FR-023）；单用户无鉴权

**Scale/Scope**: 单用户，约 1000 条任务；新增 1 个路由 `/plan`（4 个视图）、2 个数据库列、1 个索引、2 个图标名、8 个新组件、5 个 planning feature 文件（含 2 个纯函数模块）；改动 15 个既有文件

### 待澄清项（Phase 0 已全部收敛）

| 编号 | 待澄清问题                                              | 决策                                                                                                                |
| ---- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| NC-1 | 「计划归属」用时间戳还是日历日字符串存？周如何表达？    | [research.md R1](./research.md#r1-计划归属的存储形态)：`plan_day` + `plan_week` 两列 `YYYY-MM-DD`，周以周一日期标识 |
| NC-2 | 存量任务回填时如何取得「当地日期」？                    | [research.md R2](./research.md#r2-存量数据的回填)：`0006` 手写 SQL 迁移按 `APP_TIMEZONE` 回填，限制已记录           |
| NC-3 | 四个视图用几个路由、URL 参数如何与首页隔离？            | [research.md R3](./research.md#r3-路由与-url-参数形态)：单一 `/plan` + 独立 `planQuerySchema`                       |
| NC-4 | 回顾按本地自然日归集，DST 与跨年周如何处理？            | [research.md R4](./research.md#r4-本地自然日周边界与回顾统计)：`TZDate` 先把边界换算成 UTC 毫秒，再做一次范围查询   |
| NC-5 | 7 天周视图在 360px 下如何不横向滚动？                   | [research.md R5](./research.md#r5-移动端周视图布局)：移动端纵向堆叠 7 个日期分组 + 顶部紧凑分布条                   |
| NC-6 | 新视图的缓存、Suspense 与写操作刷新如何与既有机制一致？ | [research.md R6](./research.md#r6-缓存suspense-与写操作刷新)：沿用 001 R5，不引入 tag 缓存                          |
| NC-7 | 重复任务的下一次实例是否继承计划归属？                  | [research.md R7](./research.md#r7-重复实例与既有写路径的兼容)：**清空**，不自动推断                                 |
| NC-8 | 日期导航需要的图标从哪来？                              | [research.md R8](./research.md#r8-图标与守护测试)：新增 `chevron-left`、`calendar-range` 两个图标名，其余复用       |

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| 原则                  | 要求                                                                                                   | 本设计如何满足                                                                                                                                                                                                                                                                                                          | 结果                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| I 移动端优先          | 360px 可用、≥44px 触控、≥16px 输入、safe-area、dvh、不依赖 hover、三视口验证                           | [ui-plan.md](./contracts/ui-plan.md) 规定周视图在 <640px 纵向堆叠、日期导航按钮 `size-11`、输入框 `text-base`、状态用文字 + `aria-*`，全部只取 `globals.css` 语义 token；`e2e/plan-layout.spec.ts` 覆盖 360px 与三视口                                                                                                  | ✅                                                                                                  |
| II 服务端是可信边界   | 每个 action Zod 校验；schema 在 `validation.ts` 共用；DAL `server-only`；返回裁剪字段；env 经 `env.ts` | [server-actions.md](./contracts/server-actions.md) 逐个列出新增字段与 `setTaskPlan` 的全量校验，schema 在 `src/features/planning/validation.ts`；`planning/queries.ts` 首行 `server-only` 且返回裁剪读模型（[data-model.md](./data-model.md#读模型返回给客户端的裁剪字段)）；时区沿用 `tz` cookie + `APP_TIMEZONE` 回退 | ✅（本期仍为单用户、私有网络，保留 `TODO(auth)`；宪章原文为「接入身份认证后」才要求会话与归属校验） |
| III 测试即门禁        | check + build 通过；纯逻辑单测；每个用户故事 E2E 三视口；不删测试                                      | `calendar.ts` / `plan-url.ts` / `validation.ts` 各有单测；`planning.integration.test.ts` 覆盖回填、归集、撤销完成、回收站；US1–US4 各有 E2E（三视口），另有无 JS、布局、视觉用例；既有 14 个 spec 不删不改语义                                                                                                          | ✅                                                                                                  |
| IV 渐进增强与可访问性 | 核心操作 `<form action>`；水合前输入不丢；可访问名称；错误 `role="alert"`；不只靠颜色；Suspense 占位   | 日期导航／视图切换为 `<Link>` 与 `method="get"` 表单；创建复用 `Composer`（hidden 计划字段、`requestId`、`useFormDraft`、`useOfflineGuard`）；调整归属用带 `<select>` + 提交按钮的表单；所有异步读取在 `<Suspense>` 内并给同高骨架；状态以文字 + 图标 + `aria-pressed` / `aria-current` 表达                            | ✅（`ReminderFeed` 的 `null` 占位例外沿用 001 既有结论）                                            |
| V 简单优先            | 新依赖需理由；按 feature 组织；不为将来抽象；优先平台能力                                              | **零新增运行时依赖**；复用 `enrich`/`listColumns`、`TaskRow`、`Composer`、`EmptyState`、`TopBar`；不引入缓存层、组件库、日历库；新代码集中在 `src/features/planning/` 与 `src/components/planning/`；派生列 `plan_week` 的唯一复杂度已在 Complexity Tracking 说明                                                       | ✅（1 项已说明的派生列）                                                                            |
| 技术约束              | App Router、cacheComponents、无 `runtime` 段配置、Drizzle 迁移、语义化颜色变量、PWA                    | 不使用 `dynamic`/`runtime` 段配置；schema 变更经 `pnpm db:generate` 生成 `0004`（加列）与 `0005`（CHECK 表重建），回填按 0002 先例手写 `0006` 并登记 `_journal.json`；不新增颜色 token（`tokens.test.ts` 无需改动）；写操作全部 Server Actions，不新增 Route Handler；manifest 不变                                     | ✅                                                                                                  |

> **流程提示（非设计门禁）**：setup 脚本给出的 BRANCH 为 `003-daily-weekly-tasks`（由功能目录名派生），但当前实际 git 分支是 `main`——specify 阶段没有 `before_specify` 钩子，因此未创建分支。宪章「开发流程与质量门禁」要求每个功能在独立分支开发，实施前需先创建并切换到 `003-daily-weekly-tasks` 分支，再通过 PR 合入 `main`。本次 `/speckit-plan` 未改动任何 git 状态。

**Post-design re-check（Phase 1 后）**：[data-model.md](./data-model.md) 明确了两列的取值不变式与回填口径，[contracts/](./contracts/) 三份契约覆盖了 URL、写操作与 UI 可访问名称，[quickstart.md](./quickstart.md) 列出了对应全部验收场景的验证步骤；设计未引入新依赖、新表、新 Route Handler、tag 缓存或段配置，唯一新增复杂度（派生列）已记录理由与被拒绝的更简单方案。**GATE 通过。**

## Project Structure

### Documentation (this feature)

```text
specs/003-daily-weekly-tasks/
├── plan.md              # 本文件
├── research.md          # Phase 0：R1–R10 技术决策
├── data-model.md        # Phase 1：新增列、不变式、回填、读模型
├── quickstart.md        # Phase 1：运行与验证指南
├── contracts/
│   ├── routes.md          # /plan 的 URL 参数、链接、cookie、隔离约定
│   ├── server-actions.md  # 扩展的既有 action 与新增 setTaskPlan
│   └── ui-plan.md         # 对 002 ui-shell.md 的增补：组件、可访问名称、移动端布局
├── checklists/
│   └── requirements.md    # /speckit-specify 产出，已全部通过
└── tasks.md             # Phase 2（/speckit-tasks 生成，本命令不创建）
```

### Source Code (repository root)

```text
src/
├── app/
│   └── plan/page.tsx                    # 新：同步壳 + 两个 Suspense（视图内容 / ComposerSlot）
├── components/
│   ├── planning/                        # 新
│   │   ├── plan-header.tsx             #   标题（日期/周范围）、计划/回顾切换、日或周导航、回到今天/本周
│   │   ├── plan-nav.tsx                #   纯链接的上/下一天、上/下一周、日期跳转 form(method=get)
│   │   ├── day-plan.tsx                #   US1：当天任务清单 + 空状态
│   │   ├── week-plan.tsx               #   US2：7 天分组 + 「待安排」分组 + 分布条
│   │   ├── day-review.tsx              #   US3：完成清单（按完成时刻升序）+ 总数
│   │   ├── week-review.tsx             #   US4：每日分布、按日分组清单、计划完成比例
│   │   ├── plan-task-row.tsx           #   TaskRow + 调整归属表单（select + 提交）
│   │   └── plan-skeleton.tsx           #   与首屏同高的加载占位
│   ├── composer/
│   │   ├── composer.tsx                # 改：可选 plan prop → hidden planScope/planDay/planWeek
│   │   └── composer-slot.tsx           # 改：透传 plan prop
│   ├── tasks/
│   │   ├── task-row.tsx                # 改：可选 completedAtLabel（回顾视图显示完成时刻）
│   │   └── task-detail-form.tsx        # 改：显示并可编辑计划归属（FR-002/003 可见性）
│   ├── shell/sidebar.tsx               # 改：新增「今天」「本周」两个导航项
│   └── ui/icon.tsx                     # 改：PATHS 新增 chevron-left、calendar-range
├── features/
│   ├── planning/                       # 新 feature
│   │   ├── validation.ts               #   planDaySchema / planWeekSchema / planQuerySchema / taskPlanSchema
│   │   ├── calendar.ts                 #   纯函数：toWeekStart / localDayRange / formatLocalDay / weekBounds
│   │   ├── plan-url.ts                 #   纯函数：planHref / shiftPlanDate / todayHref
│   │   ├── queries.ts                  #   server-only：getDayPlan / getWeekPlan / getDayReview / getWeekReview
│   │   ├── actions.ts                  #   setTaskPlan（Zod + FormState + done()）
│   │   ├── calendar.test.ts / plan-url.test.ts / validation.test.ts
│   │   └── planning.integration.test.ts
│   └── tasks/
│       ├── validation.ts               # 改：createTaskSchema / updateTaskSchema 增加计划字段
│       ├── actions.ts                  # 改：createTask 写入计划列 + FR-004 从 dueAt 派生；updateTask 同步
│       ├── queries.ts                  # 改：导出 listColumns / enrich 供复用；TaskDetail 增加计划字段
│       └── recurring.ts                # 改：spawnNextInstance 显式清空 plan_day / plan_week
├── db/schema.ts                        # 改：tasks 增加 plan_day、plan_week 与 tasks_plan_idx
└── test/                               # 不变（沿用临时库 + next-mocks）

drizzle/
├── 0004_*.sql                          # 新：pnpm db:generate 生成的加列 + 索引
├── 0005_*.sql                          # 新：pnpm db:generate 生成的 CHECK 表重建
├── 0006_backfill_plan_dates.sql        # 新：手写存量回填（参照 0002 先例）
└── meta/_journal.json                  # 改：登记 0004 / 0005 / 0006

e2e/
├── global-setup.ts                     # 改：预热 /plan 的三个视图 URL
├── visual.spec.ts                      # 改：pagesToVisit 加入 /plan
├── layout.spec.ts                      # 改：无横向滚动路径加入 /plan
├── plan-day.spec.ts                    # 新：US1（含空标题校验、跨日隔离）
├── plan-week.spec.ts                   # 新：US2（待安排双向调整、跨周不顺延）
├── plan-review.spec.ts                 # 新：US3 + US4（撤销完成、回收站、提前/跨日完成）
├── plan-layout.spec.ts                 # 新：360px、44px 触控、纯键盘、浅色深色 axe
└── plan-no-js.spec.ts                  # 新：无 JS 创建、完成、调整归属、日期跳转
```

**Structure Decision**：单一 Next.js 全栈项目，沿用 `src/features/<feature>/{validation,queries,actions}.ts` 约定。计划与回顾都是「任务」的视图而非新实体，因此不新建数据库表，只给 `tasks` 加两列；新 feature 目录 `planning/` 承载 URL 契约、日历纯函数、只读 DAL 与唯一的写操作，避免把视图逻辑塞进已经很长的 `tasks/queries.ts`。复用 `Composer`、`TaskRow`、`EmptyState`、`TopBar` 而非重写一套，是因为这些组件已经承载了无 JS、草稿、离线与可访问性行为（宪章 IV、V）。

## Complexity Tracking

| Violation                                        | Why Needed                                                                                                                                                                                                                    | Simpler Alternative Rejected Because                                                                                                                                                                                                                                                             |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 新增派生列 `plan_week`（与 `plan_day` 存在冗余） | FR-010/011/014 要求周视图同时展示「归属该周某一天」与「归属该周但待安排」两类任务，FR-017 还要按周统计计划完成比例；存周一日期后，这三类查询都退化为单列等值条件，可共用 `tasks_plan_idx`，且跨年周按周一所在年份归属天然成立 | 只存 `plan_day`、查询时算周边界：周查询需写成 `(plan_day BETWEEN …) OR (独立周标记 = …)` 的 OR 条件，仍要第二个列，却多出两次索引扫描；把周边界/DST 计算下推到 SQL 更无法复用已有的 `TZDate` 工具，易在跨年周与夏令时出错。写操作时由服务端按 `toWeekStart()` 推导 `plan_week`，冗余受不变式约束 |

## 实施顺序建议（供 /speckit-tasks 参考）

1. schema + 迁移 + 回填（含集成测试用的 legacy 行构造）；
2. `planning/calendar.ts` / `plan-url.ts` / `validation.ts` + 单测；
3. `tasks` 侧扩展（validation / actions / queries / recurring / 详情表单）与回归测试；
4. `planning/queries.ts` + 集成测试（归集口径、回填、撤销完成、回收站、1000 条性能）；
5. `/plan` 路由、组件与侧栏、图标；
6. `setTaskPlan` 与 Composer 隐藏字段，打通无 JS 流程；
7. E2E（三视口 + 无 JS + 布局/视觉）+ 门禁。
