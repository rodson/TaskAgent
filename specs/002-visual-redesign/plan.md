# Implementation Plan: 视觉与交互重设计

**Branch**: `002-visual-redesign` | **Date**: 2026-11-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-visual-redesign/spec.md`

## Summary

当前界面的图标全部由表情或 Unicode 字符拼成，共 20 余处，跨平台不一致，这是“AI 味”的主要来源。此外，筛选/排序控件视觉权重太弱，空状态单薄，深色模式下弹层内悬停没有反馈。本次在**不改变任何业务功能和数据**的前提下：

- **视觉统一**：以 ChatGPT 式中性黑白灰为基调（澄清 Q1）。用一套内联 SVG 线性图标（Lucide 路径，零新增运行时依赖）替换全部字符图标，整理颜色、排版、圆角、阴影的语义 token，把状态层改为半透明叠加。
- **结构优化**（澄清 Q2）：
  - 搜索、筛选、排序合并为列表工具栏，并显示可逐项移除的“已生效条件”。
  - 图标按钮增加文字提示。
  - 弹层在移动端改为底部面板，桌面端锚定在按钮附近。
  - 详情页增加“返回列表”，借助 `cacheComponents` 的 `<Activity>` 保留列表滚动与筛选。
  - 重做空状态、骨架屏、提示条与产品标识。

保持不变：核心操作仍是 `<form action>` 与原生 `popover`，无 JS 可用；E2E 依赖的可访问名称不变。

## Technical Context

**Language/Version**: TypeScript 5（strict），Node.js ≥ 22

**Primary Dependencies**: Next.js 16.4.3（App Router，`cacheComponents`、`partialPrefetching`）、React 19.3、Tailwind CSS v4。**不新增运行时依赖**：图标为内联 SVG（research R1）。**新增开发依赖** `@axe-core/playwright`，用于 SC-005 页面级可访问性检查（research R14）。

**Storage**: 不涉及（无 schema 变更、无迁移）

**Testing**:

- Vitest 5，新增 `glyph-audit.test.ts`（源码字符图标扫描）与 `tokens.test.ts`（token 对比度计算）
- Playwright 1.64，三视口；按用户故事新增 `e2e/visual.spec.ts`（US1：渲染文本审计、axe 浅/深）、`e2e/controls.spec.ts`（US2：Tooltip、已设置状态、已生效条件）、`e2e/structure.spec.ts`（US3：单一搜索、底部面板、返回保留）、`e2e/states.spec.ts`（US4：空状态、Toast、CLS）

**Target Platform**: iOS Safari 17+、Android Chromium 114+、桌面浏览器。CSS 锚定定位仅作为渐进增强，不支持时回退为居中浮层。

**Project Type**: Web 应用（单一 Next.js 全栈项目）

**Performance Goals**:

- 首屏 CLS < 0.1（SC-007）
- 图标集整体 ≤ 5 KB（gzip 前）
- 动效 ≤ 200ms（FR-014）

**Constraints**:

- 只用中性灰阶 + `--danger`（FR-004）
- 对比度：文字 ≥ 4.5:1，控件边界 ≥ 3:1（FR-006）
- 宪章 I：360px 起无横向滚动，触控目标 ≥ 44px，输入框 ≥ 16px
- 无 JS 时核心操作可用
- 不改业务规则（FR-021）

**Scale/Scope**:

- 4 个路由，约 40 个组件文件
- 约 35 个图标
- 13 个颜色 token、4 个字号 token

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| 原则                  | 要求                                                                    | 本设计如何满足                                                                                                                                                                                                                                                       | 结果                       |
| --------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| I 移动端优先          | 360px 可用、≥44px、≥16px 输入、safe-area、dvh、不依赖 hover、三视口验证 | 弹层在 < 640px 改为拇指可达的底部面板（带 safe-area-bottom）；新增的顶栏按钮、已生效条件 chip、返回按钮都满足 `min-h-11`；工具栏在窄屏收为图标 + 数字；Tooltip 只是悬停/聚焦增强，触屏不依赖；`layout.spec.ts` 覆盖新增控件                                          | ✅                         |
| II 服务端是可信边界   | 写操作 Zod 校验等                                                       | 不新增、不修改任何 Server Action 或查询；已生效条件 chip 只是 GET 链接，走现有的 `listQuerySchema` 解析                                                                                                                                                              | ✅（不涉及）               |
| III 测试即门禁        | check + build；纯逻辑单测；每个故事 E2E 三视口；不删、不放宽测试        | 新增 3 个 Vitest 用例与 4 个 E2E 文件；既有 E2E 只改两处文案断言（`→` 改为“截止：”，`⏰ 标题` 改为“标题 · 截止”），断言语义不变，见 research R10/R14                                                                                                                 | ✅                         |
| IV 渐进增强与可访问性 | `<form action>`；可访问名称；不只靠颜色；键盘可用；Suspense 占位        | 继续使用原生 `popover` 与 `<details>`；已生效条件与返回按钮无 JS 可用；图标默认 `aria-hidden`，按钮名称不变；“已设置”用圆点 + chip 文字表达，“生效”用数字表达，不只靠颜色；Tooltip `aria-hidden` 避免重复播报；axe 自动检查                                          | ✅                         |
| V 简单优先            | 新依赖需理由；不为将来抽象；优先平台能力                                | 不引入图标库、组件库或定位库；用原生 popover + CSS 锚定定位（渐进增强）；返回保留复用 Next 的 Activity；新增的共享代码只有 `Icon`、`EmptyState`、`TooltipLayer`、`useClosePopoverOnHide`，各有多处现成使用点；开发依赖 `@axe-core/playwright` 见 Complexity Tracking | ✅（1 项已说明的开发依赖） |
| 技术约束              | 语义化颜色变量、浅色/深色双主题、PWA 图标                               | token 全部在 `globals.css`，组件不写死色值；`tokens.test.ts` 守护两套主题；`icon.svg`/`apple-icon.tsx`/`manifest.ts` 同步改为单色标志                                                                                                                                | ✅                         |

**Post-design re-check（Phase 1 后）**：设计模型、契约、quickstart 没有引入新的违反项。所有交互都基于平台能力（popover、details、GET 表单与链接、CSS `@supports`），只有 Tooltip 需要 JS，属于纯增强，缺失时不影响功能。**GATE 通过。**

## Project Structure

### Documentation (this feature)

```text
specs/002-visual-redesign/
├── plan.md              # 本文件
├── research.md          # Phase 0：14 项决策（图标来源/规格、状态层、Tooltip、弹层、工具栏、返回、空状态、骨架、Toast、标志、排版、动效、测试）
├── data-model.md        # Phase 1：设计 token、图标清单（替换对照表）、界面状态
├── quickstart.md        # Phase 1：自动化门禁 + 人工走查 + 可用性测试脚本
├── contracts/
│   └── ui-shell.md      # 布局、可访问名称（不变 / 新增 / 变更）、视觉规则
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2（/speckit-tasks 生成）
```

### Source Code (repository root)

```text
src/
├── app/
│   ├── globals.css                # 改：token 重整（--hover/--selected/--border-strong/--tooltip，排版 @theme）、
│   │                              #   .menu-popover 底部面板/锚定浮层、tooltip、勾选动画
│   ├── tokens.test.ts             # 新：解析 globals.css，断言两套主题对比度（SC-005）
│   ├── layout.tsx                 # 改：挂载 TooltipLayer；themeColor 对齐 token
│   ├── page.tsx                   # 改：列表工具栏（搜索 + 筛选 + 排序）、已生效条件、项目副标题
│   ├── tasks/[id]/page.tsx        # 改：顶栏“返回列表”
│   ├── trash/page.tsx             # 改：空状态
│   ├── manage/page.tsx            # 改：样式与图标
│   ├── icon.svg / apple-icon.tsx  # 改：单色标志（R11）
│   └── manifest.ts                # 改：theme/background color
├── components/
│   ├── ui/                        # 新目录：跨功能的视觉原语
│   │   ├── icon.tsx               #   Icon（约 35 个内联 SVG，Lucide ISC）
│   │   ├── empty-state.tsx        #   EmptyState
│   │   ├── tooltip-layer.tsx      #   TooltipLayer（全局单例，事件委托）
│   │   └── popover.ts             #   useClosePopoverOnHide（Activity 隐藏时关闭弹层）+ anchorStyles（锚定定位，R5）
│   ├── glyph-audit.test.ts        # 新：源码字符图标扫描（SC-001）
│   ├── shell/                     # 改：sidebar（品牌、图标）、sidebar-groups、nav-link（选中态）、
│   │                              #   top-bar（右侧操作槽、返回）、sidebar-toggle、toast-region（icon 字段）、offline-banner
│   ├── composer/                  # 改：composer（chip 图标、发送图标）、picker（data-tooltip、已设置圆点、锚点）、chip、
│   │                              #   due/recurrence/reminder/priority/tag/project-picker（图标名）
│   ├── tasks/                     # 改：task-row（复选、次要信息、菜单图标）、task-list（EmptyState、骨架）、
│   │                              #   filter-bar（胶囊按钮）、search-box、completed-group、subtask-list、
│   │                              #   trash-list、confirm-panel、undo-banner、task-detail-form
│   │                              # 新：active-filters.tsx（已生效条件 chip，服务端组件）、back-link.tsx（返回列表）
│   ├── schedule/due-fields.tsx    # 改：预览前缀“截止：”
│   ├── reminders/reminder-center.tsx  # 改：toast 用 bell 图标，去掉 ⏰
│   └── manage/                    # 改：name-list 等的按钮与图标
└── features/tasks/list-url.ts     # 改：新增“移除单个筛选条件”的 URL 生成（供 active-filters 使用，附单测）

e2e/
├── visual.spec.ts                 # 新（US1）：渲染文本字符审计、axe（浅/深）
├── controls.spec.ts               # 新（US2）：Tooltip、Composer 已设置状态、已生效条件
├── structure.spec.ts              # 新（US3）：单一搜索入口、底部面板、返回列表保留滚动与筛选
├── states.spec.ts                 # 新（US4）：空状态、Toast 图标与撤销、CLS
├── layout.spec.ts                 # 改：触控尺寸检查覆盖列表工具栏与已生效条件
├── due-reminders.spec.ts          # 改：预览断言“→”改为“截止：”；提醒 toast 过滤文本
└── reminders-missed.spec.ts       # 改：提醒 toast 过滤文本
```

**Structure Decision**：沿用单一 Next.js 项目结构。新增 `src/components/ui/` 存放与业务无关的视觉原语（图标、空状态、提示层、弹层钩子），它们会被 `shell/`、`composer/`、`tasks/`、`manage/` 多处共用，放进任何一个业务目录都不合适。本功能不涉及 `src/features/` 的业务逻辑，只在 `list-url.ts` 增加一个纯函数。

## Complexity Tracking

| Violation                                           | Why Needed                                                                                                | Simpler Alternative Rejected Because                                                                                                                         |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 新增开发依赖 `@axe-core/playwright`（不进入生产包） | SC-005 要求“自动化可访问性检查零严重问题”，且重设计会大面积改动颜色、图标与按钮结构，需要页面级的自动回归 | 只靠 `tokens.test.ts`：只能验证 token 配对，覆盖不到“图标按钮缺名称”“表单控件缺 label”“实际渲染后的对比度”；手写 DOM 规则：等于重写 axe 的子集，维护成本更高 |

## 实施顺序建议（供 /speckit-tasks 参考）

1. **基础**：token 重整、`Icon` 组件、`glyph-audit` 与 `tokens` 单测。先让两个测试跑起来，并把字符白名单与对比度配对固定下来。
2. **US1（P1）**：按 data-model §2 的对照表逐个组件替换图标，迁移状态层类名，重做品牌标志。完成后 `glyph-audit` 转绿。
3. **US2（P2）**：Tooltip、Picker 已设置圆点、筛选胶囊与已生效条件、交互状态。
4. **US3（P3）**：列表工具栏合并、移动端顶栏新建按钮、返回列表、弹层底部面板/锚定、`useClosePopoverOnHide`。
5. **US4（P4）**：EmptyState、骨架屏、Toast 图标与动效、勾选动画。
6. **收尾**：既有 E2E 两处文案断言、三视口全量回归、quickstart 人工走查。
