# Implementation Plan: 任务管理核心（增删改查、分类、截止提醒、子任务）

**Branch**: `001-task-management` | **Date**: 2026-10-30 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-task-management/spec.md`；用户补充要求：“UI 使用类似 ChatGPT 或 OpenAI 的 UI 样式”。

## Summary

把现有的“只有标题 + 勾选 + 删除”的最小任务列表，扩展为完整的个人任务管理：任务增删改查与回收站、标签/项目/优先级/状态多维分类与搜索、精确与中文相对时间截止、应用内提醒、按完成时刻计算的重复任务、单层子任务与进度。

技术上沿用现有栈（Next.js 16 App Router + cacheComponents、Server Actions、Drizzle + libSQL、Zod），界面外壳改为 ChatGPT 风格：左侧导航侧栏（移动端为原生 `popover` 抽屉）、居中内容列、底部圆角 Composer 输入框与工具条、中性灰阶配色。核心操作全部基于 `<form action>`，无 JS 可用；需要确认的操作由 Server Action 返回 `needsConfirm` 状态再渲染确认表单。唯一新增运行时依赖为 `date-fns` + `@date-fns/tz`，用于时区内的日历运算。

## Technical Context

**Language/Version**: TypeScript 5（strict），Node.js ≥ 22

**Primary Dependencies**: Next.js 16.4.3（App Router，`cacheComponents`、`partialPrefetching` 已开启）、React 19.3、Tailwind CSS v4、Drizzle ORM 0.45、Zod 4；**新增** `date-fns@^4.4` + `@date-fns/tz@^1.5`（research R3）

**Storage**: libSQL（本地 SQLite 文件 `data/local.db`；生产 Turso，但本期不部署公网），Drizzle 迁移

**Testing**: Vitest 5（单元 + 基于临时 libSQL 文件的集成测试；新增开发依赖 `happy-dom`，仅供 `useFormDraft` 等需要 DOM 的单测按文件启用），Playwright 1.64（desktop-chrome / Pixel 7 / iPhone 15，含拦截脚本包的“未水合”用例与 `page.clock` 时间控制）

**Target Platform**: 移动端浏览器优先（iOS Safari 17+、Android Chromium 114+），兼顾桌面浏览器；可添加到主屏幕的 PWA

**Project Type**: Web 应用（单一 Next.js 全栈项目）

**Performance Goals**: 1000 条任务下筛选/搜索结果 < 1 秒（SC-003）；应用打开时提醒到点后 1 分钟内显示（SC-005）；仅标题建任务 ≤ 10 秒（SC-001）

**Constraints**: 必须联网使用、断网明确提示（FR-035）；核心表单无 JS 可用；360px 起无横向滚动、触控目标 ≥ 44px、输入框 ≥ 16px；浅色/深色双主题；单用户无鉴权（澄清 Q1）

**Scale/Scope**: 单用户；约 1000 条任务、≤ 50 个标签、≤ 50 个项目；4 个页面（`/`、`/tasks/[id]`、`/trash`、`/manage`）；6 张表

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| 原则                  | 要求                                                                                                           | 本设计如何满足                                                                                                                                                                                                                         | 结果                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I 移动端优先          | 360px 可用、≥44px 触控、≥16px 输入、safe-area、dvh、不依赖 hover、三视口验证                                   | ChatGPT 式单列 + 底部 Composer + 抽屉侧栏本身移动优先；[ui-shell.md](./contracts/ui-shell.md) 规定尺寸、safe-area、`min-h-dvh`、hover 仅增强；E2E 三视口                                                                               | ✅                                                                                                                                                      |
| II 服务端是可信边界   | 每个 action Zod 校验；schema 在 `validation.ts` 共用；DAL `server-only`；返回裁剪字段；env 经 `env.ts`         | [server-actions.md](./contracts/server-actions.md) 逐个列出输入与校验；`due-parser` 在服务端重新解析；读模型裁剪见 [data-model.md](./data-model.md#读模型返回给客户端的裁剪字段)；`APP_TIMEZONE` 加入 `env.ts`；`tz` cookie 服务端校验 | ✅（鉴权：本期单用户、仅私有网络，保留 `TODO(auth)`，宪章原文为“接入身份认证后”才要求）                                                                 |
| III 测试即门禁        | check + build 通过；纯逻辑单测；每个用户故事 E2E 三视口；不删测试                                              | research R13：解析器/重复规则/状态派生单测，事务集成测试，5 个故事各有 E2E；现有 `e2e/tasks.spec.ts` 保留用例语义仅更新选择器                                                                                                          | ✅                                                                                                                                                      |
| IV 渐进增强与可访问性 | 核心操作 `<form action>`；水合前输入不丢；可访问名称；错误 `role="alert"`；不只靠颜色；键盘可用；Suspense 占位 | 全部写操作为表单；确认流程用 `needsConfirm` 状态（research R2）；抽屉/菜单用原生 `popover`/`<details>`；ui-shell 列出所有可访问名称；优先级/已延期均有文字                                                                             | ✅（请求途中断网由 `useFormDraft` 草稿暂存兜底，见 research R10；`ReminderFeed` 不渲染可见内容，其 Suspense 占位为 `null`，不违反“提供加载占位”的本意） |
| V 简单优先            | 新依赖需理由；按 feature 组织；不为将来抽象；优先平台能力                                                      | 新增 `date-fns` + `@date-fns/tz`（见 Complexity Tracking）；不引入 UI 组件库、不用 FTS、不做缓存层、不做规则模板；代码在 `src/features/{tasks,tags,projects}`                                                                          | ✅（1 项已说明的依赖）                                                                                                                                  |
| 技术约束              | App Router、cacheComponents、无 `runtime` 段配置、Drizzle 迁移、语义化颜色变量、PWA                            | 不使用段配置；迁移经 `db:generate`（含 `--custom` 种子迁移，不改已提交的 0000）；颜色全部经 `globals.css` 变量；manifest 不变                                                                                                          | ✅                                                                                                                                                      |

**Post-design re-check（Phase 1 后）**：数据模型、契约、quickstart 均未引入新的违反项；部分唯一索引、软删除、`after()` 清理均为数据库/框架自带能力。**GATE 通过。**

## Project Structure

### Documentation (this feature)

```text
specs/001-task-management/
├── plan.md              # 本文件
├── research.md          # Phase 0：13 项技术决策（UI 风格、时区、解析器、刷新、重复语义、提醒、回收站、断网、搜索、测试）
├── data-model.md        # Phase 1：6 张表、派生状态、状态变化、生命周期规则
├── quickstart.md        # Phase 1：运行与验证指南
├── contracts/
│   ├── server-actions.md  # 全部 Server Action 的输入/行为/返回
│   ├── routes.md          # 页面、URL 参数、cookie
│   └── ui-shell.md        # ChatGPT 风格外壳、组件可访问名称、视觉规则
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2（/speckit-tasks 生成，本命令不创建）
```

### Source Code (repository root)

```text
src/
├── app/
│   ├── layout.tsx                 # 改：ChatGPT 外壳（Sidebar + 顶栏 + ReminderFeed + OfflineBanner + TimezoneSync + ToastProvider）
│   ├── globals.css                # 改：新配色变量（research R1）、popover 抽屉样式、reduced-motion
│   ├── page.tsx                   # 改：任务列表 + 筛选/搜索 + Composer
│   ├── error.tsx                  # 改：“保存失败，请检查网络后重试”
│   ├── tasks/[id]/page.tsx        # 新：任务详情/编辑
│   ├── trash/page.tsx             # 新：回收站
│   └── manage/page.tsx            # 新：标签与项目管理
├── components/
│   ├── shell/                     # 新：sidebar.tsx、top-bar.tsx、toast-region.tsx、offline-banner.tsx、timezone-sync.tsx、
│   │                              #   use-offline-guard.ts、use-form-draft.ts（草稿暂存，research R10）
│   ├── composer/                  # 新：composer.tsx、composer-slot.tsx、chip.tsx、due-picker.tsx、reminder-picker.tsx、
│   │                              #   recurrence-picker.tsx、priority-picker.tsx、tag-picker.tsx、project-picker.tsx
│   ├── tasks/                     # 由现有 task-form/item/list 迁移改造：task-list.tsx、task-row.tsx、completed-group.tsx、
│   │                              #   filter-bar.tsx、search-box.tsx、task-detail-form.tsx、subtask-list.tsx、confirm-panel.tsx、
│   │                              #   trash-list.tsx、undo-banner.tsx
│   ├── reminders/                 # 新：reminder-feed.tsx（服务端）、reminder-center.tsx（客户端）
│   └── manage/                    # 新：tag-manager.tsx、project-manager.tsx
├── features/
│   ├── tasks/
│   │   ├── validation.ts          # 改：任务/子任务/列表查询 schema
│   │   ├── queries.ts             # 改：listTasks(filters)、getTaskDetail、listTrash、getDueReminders、sidebar 计数
│   │   ├── actions.ts             # 改：contracts/server-actions.md 中 tasks + subtasks 部分
│   │   ├── due-parser.ts          # 新：parseDueText（前后端共用，纯函数）
│   │   ├── recurrence.ts          # 新：nextOccurrence（纯函数）
│   │   ├── status.ts              # 新：deriveDisplayStatus、progress（纯函数）
│   │   ├── time.ts                # 新：formatDue、isValidTimeZone、endOfLocalDay（纯函数，前后端共用）
│   │   ├── timezone.ts            # 新：resolveTimeZone（server-only，读 tz cookie / APP_TIMEZONE）
│   │   ├── search.ts              # 新：escapeLike（纯函数）
│   │   ├── trash.ts               # 新：purgeExpiredTrash（server-only，不放进 "use server" 文件以免暴露为 action）
│   │   └── *.test.ts / *.integration.test.ts
│   ├── tags/{validation,queries,actions}.ts       # 新
│   └── projects/{validation,queries,actions}.ts   # 新
├── db/
│   └── schema.ts                  # 改：tasks 扩展 + subtasks、tags、task_tags、projects、recurrence_rules
├── lib/
│   ├── env.ts                     # 改：APP_TIMEZONE
│   └── form.ts                    # 新：FormState 类型与 FormData 读取工具
└── test/                          # 新：server-only.ts（空模块别名）、db.ts（临时库 + 迁移）、next-mocks.ts

drizzle/                           # 新增迁移：0001（表结构，暂留旧 completed 列）、0002（--custom：预置标签 + 回填 completed_at）、
                                   #   0003（删除 completed 列）——拆分以保证先回填再删列
e2e/
├── helpers.ts                     # 新：公共操作与布局断言
├── tasks.spec.ts                  # 改：适配新 UI，保留原用例语义
├── categories.spec.ts             # 新：US2
├── due-reminders.spec.ts          # 新：US3（page.clock）
├── recurrence.spec.ts             # 新：US4
├── subtasks.spec.ts               # 新：US5
├── no-js.spec.ts                  # 新：无 JS 核心操作
├── layout.spec.ts                 # 新：360px 无横向滚动、触控尺寸、键盘操作
└── offline.spec.ts                # 新：断网提示与草稿恢复
```

**Structure Decision**：单一 Next.js 全栈项目，沿用 CLAUDE.md 约定的 `src/features/<feature>/{validation,queries,actions}.ts` 结构；子任务、重复规则、提醒都是任务的组成部分，归入 `features/tasks`；标签与项目有独立的管理操作，各自成为 feature。纯业务逻辑（解析、重复计算、状态派生）拆为无副作用模块，以便单元测试并在客户端复用。

## Complexity Tracking

| Violation                                  | Why Needed                                                                                                                          | Simpler Alternative Rejected Because                                                                                                                                   |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 新增运行时依赖 `date-fns` + `@date-fns/tz` | FR-019（“明天下午3点”“下周X”）与 FR-025（下一个所选星期/日期 + 完成时钟点）需要在用户时区内做日历运算，并正确处理月末、跨年、夏令时 | 仅用 `Date` + `Intl` 手写时区偏移：DST 与跨月边界易错且测试成本高；Temporal 在 Node 22 / iOS Safari 不可直接用，polyfill 体积更大；dayjs 时区插件在 DST 边界有已知问题 |

## 已确认事项（2026-10-31 澄清）

原“待确认”三项均已在 spec 的 Clarifications「Session 2026-10-31」中确认：

1. **重复任务的编辑范围**：只有修改当前实例的截止时间时询问“仅本次 / 本次及以后”；修改规则本身不询问（FR-027，data-model「编辑范围」）。
2. **无 JS 时相对时间**：直接按服务端解析结果保存，保存后显示具体时间；无法识别仍拒绝（FR-019，research R4）。
3. **请求途中断网**：由 `useFormDraft` 在当前标签页暂存草稿，失败后自动填回，不自动重试（FR-035，research R10）。

同次澄清还确定：只设日期的任务不能设置提醒（FR-021）；列表行只标出非默认的优先级与状态（FR-017）。
