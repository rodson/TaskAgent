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

**Testing**: Vitest 5（单元 + 基于临时 libSQL 文件的集成测试），Playwright 1.64（desktop-chrome / Pixel 7 / iPhone 15，含 `javaScriptEnabled: false` 用例与 `page.clock` 时间控制）

**Target Platform**: 移动端浏览器优先（iOS Safari 17+、Android Chromium 114+），兼顾桌面浏览器；可添加到主屏幕的 PWA

**Project Type**: Web 应用（单一 Next.js 全栈项目）

**Performance Goals**: 1000 条任务下筛选/搜索结果 < 1 秒（SC-003）；应用打开时提醒到点后 1 分钟内显示（SC-005）；仅标题建任务 ≤ 10 秒（SC-001）

**Constraints**: 必须联网使用、断网明确提示（FR-035）；核心表单无 JS 可用；360px 起无横向滚动、触控目标 ≥ 44px、输入框 ≥ 16px；浅色/深色双主题；单用户无鉴权（澄清 Q1）

**Scale/Scope**: 单用户；约 1000 条任务、≤ 50 个标签、≤ 50 个项目；4 个页面（`/`、`/tasks/[id]`、`/trash`、`/manage`）；6 张表

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 要求 | 本设计如何满足 | 结果 |
|------|------|----------------|------|
| I 移动端优先 | 360px 可用、≥44px 触控、≥16px 输入、safe-area、dvh、不依赖 hover、三视口验证 | ChatGPT 式单列 + 底部 Composer + 抽屉侧栏本身移动优先；[ui-shell.md](./contracts/ui-shell.md) 规定尺寸、safe-area、`min-h-dvh`、hover 仅增强；E2E 三视口 | ✅ |
| II 服务端是可信边界 | 每个 action Zod 校验；schema 在 `validation.ts` 共用；DAL `server-only`；返回裁剪字段；env 经 `env.ts` | [server-actions.md](./contracts/server-actions.md) 逐个列出输入与校验；`due-parser` 在服务端重新解析；读模型裁剪见 [data-model.md](./data-model.md#读模型返回给客户端的裁剪字段)；`APP_TIMEZONE` 加入 `env.ts`；`tz` cookie 服务端校验 | ✅（鉴权：本期单用户、仅私有网络，保留 `TODO(auth)`，宪章原文为“接入身份认证后”才要求） |
| III 测试即门禁 | check + build 通过；纯逻辑单测；每个用户故事 E2E 三视口；不删测试 | research R13：解析器/重复规则/状态派生单测，事务集成测试，5 个故事各有 E2E；现有 `e2e/tasks.spec.ts` 保留用例语义仅更新选择器 | ✅ |
| IV 渐进增强与可访问性 | 核心操作 `<form action>`；水合前输入不丢；可访问名称；错误 `role="alert"`；不只靠颜色；键盘可用；Suspense 占位 | 全部写操作为表单；确认流程用 `needsConfirm` 状态（research R2）；抽屉/菜单用原生 `popover`/`<details>`；ui-shell 列出所有可访问名称；优先级/已延期均有文字 | ✅（已知限制：请求途中断网可能丢失输入，见 research R10） |
| V 简单优先 | 新依赖需理由；按 feature 组织；不为将来抽象；优先平台能力 | 新增 `date-fns` + `@date-fns/tz`（见 Complexity Tracking）；不引入 UI 组件库、不用 FTS、不做缓存层、不做规则模板；代码在 `src/features/{tasks,tags,projects}` | ✅（1 项已说明的依赖） |
| 技术约束 | App Router、cacheComponents、无 `runtime` 段配置、Drizzle 迁移、语义化颜色变量、PWA | 不使用段配置；迁移经 `db:generate`（含 `--custom` 种子迁移，不改已提交的 0000）；颜色全部经 `globals.css` 变量；manifest 不变 | ✅ |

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
│   ├── layout.tsx                 # 改：ChatGPT 外壳（Sidebar + 顶栏 + ReminderCenter + OfflineBanner + TimezoneSync）
│   ├── globals.css                # 改：新配色变量（research R1）、popover 抽屉样式、reduced-motion
│   ├── page.tsx                   # 改：任务列表 + 筛选/搜索 + Composer
│   ├── error.tsx                  # 改：“保存失败，请检查网络后重试”
│   ├── tasks/[id]/page.tsx        # 新：任务详情/编辑
│   ├── trash/page.tsx             # 新：回收站
│   └── manage/page.tsx            # 新：标签与项目管理
├── components/
│   ├── shell/                     # 新：sidebar.tsx、top-bar.tsx、toast-region.tsx、offline-banner.tsx、timezone-sync.tsx
│   ├── composer/                  # 新：composer.tsx、due-picker.tsx、recurrence-picker.tsx、chip.tsx
│   ├── tasks/                     # 由现有 task-form/item/list 迁移改造：task-list.tsx、task-row.tsx、completed-group.tsx、
│   │                              #   filter-bar.tsx、search-box.tsx、task-detail-form.tsx、subtask-list.tsx、confirm-panel.tsx
│   └── reminders/reminder-center.tsx
├── features/
│   ├── tasks/
│   │   ├── validation.ts          # 改：任务/子任务/列表查询 schema
│   │   ├── queries.ts             # 改：listTasks(filters)、getTaskDetail、listTrash、getDueReminders、sidebar 计数
│   │   ├── actions.ts             # 改：contracts/server-actions.md 中 tasks + subtasks 部分
│   │   ├── due-parser.ts          # 新：parseDueText（前后端共用，纯函数）
│   │   ├── recurrence.ts          # 新：nextOccurrence（纯函数）
│   │   ├── status.ts              # 新：deriveDisplayStatus、progress（纯函数）
│   │   ├── time.ts                # 新：resolveTimeZone（读 cookie/env）、formatDue
│   │   └── *.test.ts / *.integration.test.ts
│   ├── tags/{validation,queries,actions}.ts       # 新
│   └── projects/{validation,queries,actions}.ts   # 新
├── db/
│   └── schema.ts                  # 改：tasks 扩展 + subtasks、tags、task_tags、projects、recurrence_rules
└── lib/
    └── env.ts                     # 改：APP_TIMEZONE

drizzle/                           # 新增迁移：0001（表结构）、0002（--custom：预置标签 + 旧数据回填）
e2e/
├── tasks.spec.ts                  # 改：适配新 UI，保留原用例语义
├── categories.spec.ts             # 新：US2
├── due-reminders.spec.ts          # 新：US3（page.clock）
├── recurrence.spec.ts             # 新：US4
├── subtasks.spec.ts               # 新：US5
└── no-js.spec.ts                  # 新：无 JS 核心操作
```

**Structure Decision**：单一 Next.js 全栈项目，沿用 CLAUDE.md 约定的 `src/features/<feature>/{validation,queries,actions}.ts` 结构；子任务、重复规则、提醒都是任务的组成部分，归入 `features/tasks`；标签与项目有独立的管理操作，各自成为 feature。纯业务逻辑（解析、重复计算、状态派生）拆为无副作用模块，以便单元测试并在客户端复用。

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| 新增运行时依赖 `date-fns` + `@date-fns/tz` | FR-019（“明天下午3点”“下周X”）与 FR-025（下一个所选星期/日期 + 完成时钟点）需要在用户时区内做日历运算，并正确处理月末、跨年、夏令时 | 仅用 `Date` + `Intl` 手写时区偏移：DST 与跨月边界易错且测试成本高；Temporal 在 Node 22 / iOS Safari 不可直接用，polyfill 体积更大；dayjs 时区插件在 DST 边界有已知问题 |

## 待确认（建议在 `/speckit-tasks` 前确认）

1. **重复任务“仅本次 / 本次及以后”的范围**（research R6-2）：本计划将其限定为只作用于“截止时间与重复规则”；标题、标签等内容修改总是延续到以后的实例。若需要“仅本次改标题”，需为每个规则保存完整任务模板，复杂度显著上升。
2. **无 JS 时相对时间无实时预览**（research R4）：无 JS 时服务端直接解析并保存，保存后在任务上显示具体时间，而非“保存前确认”。
3. **请求途中断网可能丢失输入**（research R10）：发起提交前已断网时输入会保留；仅“提交过程中恰好断网”的竞态无法保证。
