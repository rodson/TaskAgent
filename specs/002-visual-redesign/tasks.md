---
description: "视觉与交互重设计的实现任务清单"
---

# Tasks: 视觉与交互重设计

**Input**: Design documents from `/specs/002-visual-redesign/`

**Prerequisites**: plan.md、spec.md、research.md、data-model.md、contracts/ui-shell.md、quickstart.md

**Tests**: 包含测试任务。宪章原则 III 要求纯逻辑有 Vitest 单测、每个用户故事主流程有三视口 Playwright E2E；research R14 规定了测试范围（`glyph-audit`、`tokens`、`list-url` 单测，以及按故事拆分的 4 个 E2E 文件）。每个故事中的测试任务先写，并确认在实现前失败。

> **后续调整**：侧栏当前只保留「全部任务 / 已延期 / 回收站 / 管理」；「今天 / 本周」入口已移除，首页改为按截止时间的快捷筛选。最新布局以 `contracts/ui-shell.md` 为准，以下任务清单保留历史记录。

**Organization**: 任务按用户故事分组，每个故事可独立实现和验收。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行（不同文件，且不依赖未完成的任务）
- **[Story]**: 所属用户故事（US1–US4）
- 描述中均给出确切的文件路径

## Path Conventions

单一 Next.js 全栈项目（见 plan.md「Project Structure」）：

- `src/app/`：路由与全局样式
- `src/components/ui/`：新增的视觉原语
- `src/components/{shell,composer,tasks,schedule,reminders,manage}/`：业务组件
- `e2e/`：Playwright
- 单测与源文件同目录

## 通用实现约定（每个任务都适用）

- 写 Next.js 相关代码前，先读 `node_modules/next/dist/docs/01-app/` 中对应指南（AGENTS.md 要求）。涉及路由保留与弹层时，必读 `02-guides/preserving-ui-state.md`。
- **不改任何业务逻辑**：不改 Server Action、不改 DAL、不改 schema（FR-021）。只改展示与交互。唯一的逻辑新增是 `src/features/tasks/list-url.ts` 中的纯函数。
- **样式**：
  - 颜色、字号、圆角、阴影只用 [data-model.md §1](./data-model.md#1-设计基调design-tokens) 定义的 token 工具类（`bg-hover`、`bg-selected`、`border-border-strong`、`text-title`、`text-body`、`text-meta`、`text-label`、`shadow-popover` 等），不写死色值。
  - 彩色只用 `text-danger` / `bg-danger`。
- **图标**：只用 `<Icon name=… size="md|sm" />`（`src/components/ui/icon.tsx`）。名称与位置按 [data-model.md §2](./data-model.md#2-图标集) 对照表。仅含图标的按钮必须有 `aria-label`。
- **可访问名称**以 [contracts/ui-shell.md](./contracts/ui-shell.md) 为准：标“不变”的名称一律不改。
- **宪章约束**：
  - 触控目标 `min-h-11` / `size-11`；输入框 `text-base`（16px）
  - 交互不依赖 hover；核心操作保持 `<form action>`、原生 `popover`、`<details>`，无 JS 可用
  - 未缓存数据读取仍在 `<Suspense>` 内

---

## Phase 1: Setup（共享基础设施）

**Purpose**: 开发依赖与新目录

- [x] T001 安装开发依赖：`pnpm add -D @axe-core/playwright`，更新 `package.json` 与 `pnpm-lock.yaml`（plan「Complexity Tracking」已说明理由，只用于 E2E，不进入生产包）
- [x] T002 [P] 新建目录 `src/components/ui/`，添加 `src/components/ui/README.md` 一行说明：“与业务无关的视觉原语（图标、空状态、提示层、弹层工具），见 specs/002-visual-redesign/data-model.md”

---

## Phase 2: Foundational（阻塞所有用户故事的前置）

**Purpose**: 设计 token 与图标组件。所有故事都依赖它们。

**⚠️ CRITICAL**: 本阶段完成前不得开始任何用户故事

- [x] T003 [P] 新建 `src/app/tokens.test.ts`（先写，预期失败）：
  - **解析**：用 `fs` 读取 `src/app/globals.css`，分别解析 `:root { … }` 与 `@media (prefers-color-scheme: dark) { :root { … } }` 中的 `--name: #rrggbb;` 声明（只需支持 6 位十六进制），得到 light/dark 两个映射。
  - **计算**：实现 WCAG 相对亮度与对比度函数（sRGB 线性化：`c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)^2.4`；`L = 0.2126R + 0.7152G + 0.0722B`；`ratio = (L1+0.05)/(L2+0.05)`）。
  - **断言**：对两套主题分别断言
    - `foreground`、`muted` 对 `background`、`sidebar`、`surface` ≥ 4.5
    - `border-strong` 对 `background`、`surface` ≥ 3
    - `danger` 对 `background`、`surface` ≥ 4.5
    - `primary-foreground` 对 `primary` ≥ 4.5
    - `tooltip-foreground` 对 `tooltip` ≥ 4.5
  - 另断言 `globals.css` 中不再出现 `--surface-hover`。
- [x] T004 重写 `src/app/globals.css` 的 token 部分，按 [data-model.md §1](./data-model.md#1-设计基调design-tokens)：
  - **浅色 `:root`**：

    | token                  | 值                                                     |
    | ---------------------- | ------------------------------------------------------ |
    | `--background`         | #ffffff                                                |
    | `--sidebar`            | #f9f9f9                                                |
    | `--surface`            | #ffffff                                                |
    | `--foreground`         | #0d0d0d                                                |
    | `--muted`              | #5d5d5d                                                |
    | `--border`             | #e5e5e5                                                |
    | `--border-strong`      | #8f8f8f                                                |
    | `--hover`              | rgb(0 0 0 / 5%)                                        |
    | `--selected`           | rgb(0 0 0 / 8%)                                        |
    | `--primary`            | #0d0d0d                                                |
    | `--primary-foreground` | #ffffff                                                |
    | `--danger`             | #d92d20                                                |
    | `--tooltip`            | #0d0d0d                                                |
    | `--tooltip-foreground` | #ffffff                                                |
    | `--ring`               | color-mix(in srgb, var(--foreground) 40%, transparent) |
    | `--shadow-popover`     | 0 8px 24px rgb(0 0 0 / 12%)                            |

  - **深色**：

    | token                  | 值                          |
    | ---------------------- | --------------------------- |
    | `--background`         | #212121                     |
    | `--sidebar`            | #181818                     |
    | `--surface`            | #2f2f2f                     |
    | `--foreground`         | #ececec                     |
    | `--muted`              | #b4b4b4                     |
    | `--border`             | #3a3a3a                     |
    | `--border-strong`      | #8a8a8a                     |
    | `--hover`              | rgb(255 255 255 / 7%)       |
    | `--selected`           | rgb(255 255 255 / 10%)      |
    | `--primary`            | #ffffff                     |
    | `--primary-foreground` | #0d0d0d                     |
    | `--danger`             | #f97066                     |
    | `--tooltip`            | #0d0d0d                     |
    | `--tooltip-foreground` | #ffffff                     |
    | `--shadow-popover`     | 0 8px 24px rgb(0 0 0 / 40%) |

  - 删除 `--surface-hover`。
  - **`@theme inline`**：
    - 新增颜色映射：`--color-border-strong`、`--color-hover`、`--color-selected`、`--color-tooltip`、`--color-tooltip-foreground`、`--color-ring`。
    - 新增 `--shadow-popover: var(--shadow-popover)`。
    - 新增字号 token：

      | token          | 字号      | 行高     | 字重 |
      | -------------- | --------- | -------- | ---- |
      | `--text-title` | 1rem      | 1.5rem   | 600  |
      | `--text-body`  | 0.9375rem | 1.375rem | —    |
      | `--text-meta`  | 0.8125rem | 1.125rem | —    |
      | `--text-label` | 0.75rem   | 1rem     | 500  |

      行高和字重分别用 `--text-*--line-height`、`--text-*--font-weight` 写法。
  - 焦点样式改为 `outline: 2px solid var(--ring)`。
  - 运行 T003，使其通过。
- [x] T005 全局迁移状态层类名（依赖 T004）。用 `grep -rn "surface-hover" src` 找出全部约 37 处，按 data-model §1 迁移：
  - `hover:bg-surface-hover` → `hover:bg-hover`
  - `active:bg-surface-hover` → `active:bg-selected`
  - `aria-[current=page]:bg-surface-hover` → `aria-[current=page]:bg-selected`
  - 进行中徽标 `bg-surface-hover`（`src/components/tasks/task-row.tsx`）→ `bg-selected`
  - 骨架屏 `bg-surface-hover`（`task-list.tsx`、`sidebar-groups.tsx`、`tasks/[id]/page.tsx`）→ `bg-selected`

  完成后 `grep -rn "surface-hover" src` 无结果，`pnpm typecheck && pnpm lint` 通过。

- [x] T006 [P] 新建 `src/components/ui/icon.tsx`（不加 `"use client"`）：
  - **版权**：文件头注释注明图标路径来自 Lucide（https://lucide.dev），ISC License，Copyright (c) Lucide Contributors。
  - **类型**：导出 `IconName` 联合类型与 `Icon({ name, size = "md", filled = false, className, label }: …)`。
  - **SVG 属性**：渲染 `<svg viewBox="0 0 24 24" width/height={size === "sm" ? 16 : size === "lg" ? 24 : 20} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className ?? ""}`}>`。
  - **可访问性**：无 `label` 时加 `aria-hidden`；有 `label` 时加 `role="img"` 与 `aria-label={label}`。
  - **图标表**：内部 `const PATHS: Record<IconName, React.ReactNode>` 收录以下 Lucide 图标的 `<path>`/`<circle>`/`<rect>` 子元素：`square-pen`、`search`、`list-todo`、`clock-alert`、`trash-2`、`settings-2`、`folder`、`archive`、`hash`、`plus`、`panel-left`、`arrow-left`、`list-filter`、`arrow-up-down`、`check`、`calendar`、`repeat`、`bell`、`flag`、`arrow-up`、`arrow-down`、`ellipsis`、`x`、`chevron-right`、`rotate-ccw`、`circle-alert`、`wifi-off`、`circle-check`。
  - `lg`（24px）只供 EmptyState 使用。

**Checkpoint**: token 与图标组件就绪，`pnpm check` 通过。界面此时外观基本不变，只有状态层颜色变化。

---

## Phase 3: User Story 1 - 统一、专业的图标与视觉语言 (Priority: P1) 🎯 MVP

**Goal**: 全部字符图标替换为统一的线性图标，字号层级清晰，浅色/深色模式对比度达标，品牌标志改为单色。

**Independent Test**: 在浅色/深色、桌面/手机视口下逐页浏览（全部任务、已延期、项目视图、任务详情、回收站、管理）：没有表情或字符图标，图标风格一致，层级清晰（quickstart §2 第 1、2 项）。

### Tests for User Story 1 ⚠️

> 先写这些测试，确认在实现前失败

- [x] T007 [P] [US1] 新建 `src/components/glyph-audit.test.ts`：
  - **扫描范围**：用 `fs` 递归读取 `src/**/*.tsx`（排除 `*.test.tsx`）。逐文件先去掉 `//` 行注释与 `/* … */`、`{/* … */}` 块注释。
  - **禁用字符**：断言剩余文本不含正则 `/[\p{Extended_Pictographic}←-⇿⌀-⏿■-◿☀-➿⬀-⯿]/u` 匹配的字符。
  - **白名单**：`·`（U+00B7）与 `…`（U+2026）不在上述范围内，天然放行。
  - **失败信息**：列出 `文件:行号:字符`。
  - **JSX 文本 `#`**：额外断言 `src/components/**/*.tsx` 中不存在单独作为图标的 `#` 文本节点。用正则 `/>\s*#\s*[<{]/` 与 `/[>"]\s*#\s/` 检查。
- [x] T008 [P] [US1] 新建 `e2e/visual.spec.ts`：
  - **准备**：用 `helpers.ts` 的 `createTask` 创建一个带“高”优先级与一个标签的任务（`createTaskWith`），以便列表行渲染次要信息。
  - **渲染文本审计**：对 `/`、`/?status=overdue`、该任务详情 `/tasks/[id]`、`/trash`、`/manage` 五个页面，在 `page.evaluate` 中用 `document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)` 遍历可见文本节点（排除 `script`/`style`、祖先 `display:none` 的节点）。断言没有节点匹配 T007 同一正则。
  - **axe 检查**：对同样五个页面，分别在 `page.emulateMedia({ colorScheme: "light" })` 与 `"dark"` 下，用 `new AxeBuilder({ page }).analyze()` 检查。断言 `violations.filter(v => v.impact === "serious" || v.impact === "critical")` 为空，失败时输出 `id` 与 `nodes[].target`。

### Implementation for User Story 1

- [x] T009 [P] [US1] 改写 `src/components/shell/sidebar.tsx`：
  - **图标**：`NAV` 的 `icon` 字段改为 `IconName`：
    - 全部任务 `list-todo`
    - 已延期 `clock-alert`
    - 回收站 `trash-2`
    - 管理 `settings-2`
    - 新建任务 `square-pen`
    - 搜索任务 `search`

    渲染为 `<Icon name=… />`，去掉 `<span className="w-4 text-center">`。

  - **品牌**：品牌行改为 `<p className="flex min-h-11 items-center gap-2 px-3 text-[15px] font-semibold"><BrandMark />TaskAgent</p>`。在同文件定义 `BrandMark`：24px 圆角方形 SVG，`rx=7`，`fill="currentColor"`，内含 `stroke` 为 `var(--background)` 的圆圈与对勾，`aria-hidden`。
  - **计数**：已延期计数用 `text-meta text-muted tabular-nums`。
- [x] T010 [P] [US1] 改写 `src/components/shell/nav-link.tsx` 的 `itemClass`：
  - 字号改为 `text-body`
  - 圆角改为 `rounded-[10px]`
  - 悬停 `hover:bg-hover`，按下 `active:bg-selected`
  - 当前项 `aria-[current=page]:bg-selected aria-[current=page]:font-medium`
  - 图标默认 `text-muted`，当前项图标转为前景色：`[&_svg]:text-muted aria-[current=page]:[&_svg]:text-foreground`

  `onSelect` 逻辑不变。

- [x] T011 [P] [US1] 改写 `src/components/shell/sidebar-groups.tsx`：
  - **分组标题**：`GroupHeader` 标题用 `text-label text-muted`。
  - **新建按钮**：`+` 改为 `<Icon name="plus" />`，按钮保持 `size-11`，圆角 `rounded-[10px]`。
  - **项目条目**：`📁` 改为 `folder`。
  - **已归档**：`🗄` 改为 `archive`；summary 的 `▸` 改为 `<Icon name="chevron-right" size="sm" className="transition-transform group-open:rotate-90" />`。
  - **标签条目**：`#` 改为 `<Icon name="hash" />`。
  - 分组之间用 `gap-6` 区分层级。
- [x] T012 [P] [US1] 改写 `src/components/shell/sidebar-toggle.tsx`：把内联三横线 SVG 换成 `<Icon name="panel-left" />`，行为不变。改写 `src/components/shell/top-bar.tsx`：`h1` 用 `text-title`。
- [x] T013 [P] [US1] 改写 `src/components/composer/picker.tsx`：
  - `icon` prop 类型改为 `IconName`，按钮内渲染 `<Icon name={icon} />`，去掉 `text-lg` 与 `<span aria-hidden>`。
  - 弹层 class 统一为 `menu-popover … rounded-2xl border border-border bg-surface shadow-popover`。
  - `optionClass` 改用 `text-body rounded-[10px] hover:bg-hover`。

  同步修改 6 个调用处的 `icon` 值：
  - `src/components/composer/due-picker.tsx`：`calendar`
  - `src/components/composer/recurrence-picker.tsx`：`repeat`
  - `src/components/composer/reminder-picker.tsx`：`bell`
  - `src/components/composer/priority-picker.tsx`：`flag`
  - `src/components/composer/tag-picker.tsx`：`hash`
  - `src/components/composer/project-picker.tsx`：`folder`

- [x] T014 [P] [US1] 改写 `src/components/composer/chip.tsx` 与 `src/components/composer/composer.tsx`：
  - **Chip**：增加 `icon: IconName` prop，渲染为 `<Icon name={icon} size="sm" />` + 文字，样式 `text-meta gap-1.5 bg-selected`；清除按钮 `✕` 改为 `<Icon name="x" size="sm" />`。
  - **Composer 中的 chip**：去掉字符前缀（`📅 🔁 🔔 ⚑ 📁 #`），改为向 Chip 传 `icon`：
    - 截止 `calendar`
    - 重复 `repeat`
    - 提醒 `bell`
    - 优先级 `flag`，“高”时 `filled`（Chip 再加可选 `filled` prop）
    - 项目 `folder`
    - 标签 `hash`
  - **发送按钮**：内联 SVG 换成 `<Icon name="arrow-up" />`。
  - **外框**：Composer 外框阴影改为 `shadow-[0_2px_12px_rgb(0_0_0/0.06)]`。
- [x] T015 [P] [US1] 改写 `src/components/tasks/task-row.tsx`：
  - **复选按钮**：
    - 未完成为 `<span className="size-5 rounded-full border-[1.5px] border-border-strong" />`。
    - 已完成为 `<span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><Icon name="check" size="sm" /></span>`（去掉字符 `✓`）。
  - **`TaskMeta`**：
    - 优先级高：`<Icon name="flag" size="sm" filled />高`；中：`<Icon name="flag" size="sm" />中`。
    - 已延期：`<Icon name="clock-alert" size="sm" />已延期`。
    - 重复：`<Icon name="repeat" size="sm" label="重复任务" />`，保留可访问名称“重复任务”。
    - 项目：`<Icon name="folder" size="sm" />{name}`；标签：`<Icon name="hash" size="sm" />{name}`。
    - 每项为 `inline-flex items-center gap-1`；整行用 `text-meta text-muted`。
    - 顺序固定为：优先级 → 状态 → 截止时间 → 进度 → 重复 → 项目 → 标签（data-model §3）。
  - **标题**：`text-body`，最多两行：`line-clamp-2`。
  - **菜单**：
    - “⋯”按钮改为 `<Icon name="ellipsis" />`。
    - 菜单弹层 class 同 T013 的弹层规格。
    - 菜单项前加 sm 图标：设为进行中/待办用 `circle-check`，删除用 `trash-2`。
  - **行**：圆角 `rounded-[10px]`，悬停 `hover:bg-hover`。
- [x] T016 [P] [US1] 改写 `src/components/tasks/filter-bar.tsx`、`src/components/tasks/search-box.tsx` 与 `src/components/tasks/completed-group.tsx`，本任务只做图标替换（布局在 US2/US3 再调整）：
  - **filter-bar**：`⚲` → `list-filter`；`⇅` → `arrow-up-down`；排序菜单的 `✓` → `<Icon name="check" size="sm" />`；两个面板 class 同 T013 的弹层规格。
  - **search-box**：`⌕` → `<Icon name="search" size="sm" />`。
  - **completed-group**：`▸` → `chevron-right`（`group-open:rotate-90`），summary 用 `text-body text-muted`。
- [x] T017 [P] [US1] 改写 `src/components/tasks/subtask-list.tsx`：
  - 子任务复选框内的 `"✓"` → `<Icon name="check" size="sm" />`；未完成边框 `border-border-strong`，圆角保持 `rounded-md`。
  - `↑` → `arrow-up`、`↓` → `arrow-down`、`✕` → `x`，均为 sm。
  - 新增子任务输入框改为 `border-border-strong`。
- [x] T018 [P] [US1] 改写 `src/components/shell/toast-region.tsx` 与 `src/components/shell/offline-banner.tsx`：
  - **toast-region**：关闭按钮 `✕` → `<Icon name="x" size="sm" />`；卡片圆角 `rounded-[14px]`，阴影 `shadow-popover`；文字 `text-body`。
  - **offline-banner**：文案前加 `<Icon name="wifi-off" size="sm" />`，行改为 `flex items-center justify-center gap-2`，文案不变。
- [x] T019 [P] [US1] 去掉文本中的字符图标，并同步更新对应 E2E 断言（只改文案，不放宽语义，宪章 III）：
  - `src/components/schedule/due-fields.tsx` 第 98 行，预览 `→ ${label}` 改为 `截止：${label}`。
  - `e2e/due-reminders.spec.ts` 第 38 行，`toContainText("→")` 改为 `toContainText("截止：")`。
  - `src/components/reminders/reminder-center.tsx` 第 33 行，消息改为 `` `${r.title} · 截止 ${r.dueLabel}` ``。
  - `e2e/due-reminders.spec.ts` 第 46 行与 `e2e/reminders-missed.spec.ts` 第 34 行，`hasText: \`⏰ ${title}\``改为 `` hasText:`${title} · 截止` ``。
- [x] T020 [P] [US1] 统一详情页与管理页的控件边界与字号：
  - `src/components/tasks/task-detail-form.tsx`、`src/components/schedule/due-fields.tsx`、`src/components/schedule/reminder-fields.tsx`、`src/components/schedule/recurrence-fields.tsx`、`src/components/manage/name-list.tsx`：所有 `input`/`textarea`/`select` 的边框从 `border-border` 改为 `border-border-strong`（FR-006，3:1），聚焦 `focus:border-foreground`，字号保持 `text-base`。
  - 分组标题、legend 用 `text-label text-muted`。
  - 次要说明用 `text-meta text-muted`。
  - `src/components/tasks/confirm-panel.tsx`、`src/components/tasks/undo-banner.tsx`、`src/components/tasks/trash-list.tsx`：卡片圆角 `rounded-[14px]`，按钮悬停 `hover:bg-hover`；回收站“恢复”按钮前加 `<Icon name="rotate-ccw" size="sm" />`。
- [x] T021 [P] [US1] 产品标识与 PWA 图标（research R11）：
  - **`src/app/icon.svg`**：64×64，`rx=14` 圆角方形，填充 #0d0d0d；内部白色描边（`stroke-width` 4.5）的圆圈 `r=16` 加对勾 `M25 32.5l5 5 9-10`。再加 `<style>@media (prefers-color-scheme: dark){rect{fill:#fff}path,circle{stroke:#0d0d0d}}</style>`。
  - **`src/app/apple-icon.tsx`**：背景改为 #0d0d0d，绘制同款圆圈与对勾。
  - **`src/app/manifest.ts`**：`theme_color` 与 `background_color` 改为 `#ffffff`。
  - **`src/app/layout.tsx`**：`viewport.themeColor` 保持 #ffffff / #212121（核对与 token 一致）。

**Checkpoint**: T007（glyph-audit）与 T008（visual.spec）通过；`pnpm check` 与全部既有 E2E 通过。US1 可独立验收并交付。

---

## Phase 4: User Story 2 - 一眼看懂、点得准的操作控件 (Priority: P2)

**Goal**: 图标按钮有文字提示；Composer 已设置状态清晰；筛选/排序是明显控件并显示生效条件，可逐项清除；所有控件状态反馈统一。

**Independent Test**: 未用过本应用的用户不看说明，完成“添加明天下午 3 点截止、高优先级、带‘工作’标签的任务”与“筛选已延期任务并按优先级排序”（quickstart §2 第 3、4 项，§3）。

### Tests for User Story 2 ⚠️

- [x] T022 [P] [US2] 新建 `src/features/tasks/list-url.test.ts`（先写，预期失败）。为 T025 的 `activeFilterItems` 编写用例：
  - **仅标签/优先级/状态**：`{ tag: ["t1"], priority: ["high"], status: ["overdue"], q: "牛奶", project: "p1", sort: "priority" }` 返回 3 项。
  - **href 正确**：每项的 `href` 只去掉该条件，并保留 `q`、`project`、`sort`。例：移除 `high` 后等于 `listHref({ q: "牛奶", tag: ["t1"], project: "p1", status: ["overdue"], sort: "priority" })`，用 `listHref` 生成期望值，不要手写 URL，避免中文编码与参数顺序问题。
  - **label 正确**：
    - 标签取自传入的 `tagNames` 映射；映射里没有该 id 的标签项跳过。
    - 优先级为“高”“中”“低”。
    - 状态为“待办”“进行中”“已延期”“已完成”。
  - **无筛选**：返回 `[]`。
  - **清除全部链接**：`clearFiltersHref(query)` 返回只保留 `q`、`project`、`sort` 的 URL。
- [x] T023 [P] [US2] 新建 `e2e/controls.spec.ts`：
  - **Tooltip**（只在 `desktop-chrome` 项目运行，用 `test.skip(testInfo.project.name !== "desktop-chrome")`）：
    - 鼠标悬停“设置截止时间”按钮，600ms 内出现文字“截止时间”的可见元素。
    - 移开后消失。
    - 用 Tab 聚焦“设置优先级”，出现“优先级”。
  - **已设置状态**（三视口）：
    - 设置优先级“高”后，Composer 内出现包含“高”的 chip，且“清除优先级”按钮可见。
    - “设置优先级”按钮带 `data-active` 属性。
    - 点“清除优先级”后 chip 消失。
  - **已生效条件**（三视口）：
    - 打开“筛选”，勾选“高”与一个标签。
    - 断言按钮名称为“筛选（2）”。
    - 出现 `list` “已生效的筛选条件”，内含 link “移除筛选：高”与“清除全部”。
    - 点“移除筛选：高”后，按钮变为“筛选（1）”。
    - 点“清除全部”后，列表消失，按钮变回“筛选”。

### Implementation for User Story 2

- [x] T024 [P] [US2] 新建 `src/components/ui/tooltip-layer.tsx`（`"use client"`，research R4）：
  - **元素**：导出 `TooltipLayer()`，渲染一个 `<div popover="manual" aria-hidden className="tooltip">`。
  - **事件**：在 `useEffect` 中给 `document` 绑定：
    - `pointerover`：仅 `event.pointerType === "mouse"`；`closest("[data-tooltip]")` 命中时 400ms 后显示。
    - `pointerout` / `focusout` / `scroll`（capture）/ `pointerdown` / `keydown` Escape：隐藏并清除计时器。
    - `focusin`：仅 `target.matches(":focus-visible")`；命中 `[data-tooltip]` 时立即显示。
  - **显示与定位**：显示时写入文字，调用 `showPopover()`，按目标 `getBoundingClientRect()` 定位到上方 8px；上方空间小于 40px 时放到下方。水平居中，并夹在 `[8px, innerWidth - 8px]` 内。
  - **样式**：在 `src/app/globals.css` 新增 `.tooltip`：
    - `position: fixed; margin: 0; inset: auto; padding: 4px 8px; border-radius: 6px;`
    - `background: var(--tooltip); color: var(--tooltip-foreground); font-size: 0.8125rem; pointer-events: none;`
    - 120ms 淡入
  - **挂载**：在 `src/app/layout.tsx` 的 `ToastProvider` 内、`TimezoneSync` 旁挂载 `<TooltipLayer />`。
- [x] T025 [US2] 在 `src/features/tasks/list-url.ts` 新增纯函数（依赖 T022），运行 T022 通过：
  - `activeFilterItems(query: ListQuery, tagNames: Map<string, string>): { key: string; label: string; href: string }[]`
  - `clearFiltersHref(query: ListQuery): string`（等价于 `listHref({ q, project, sort })`）

  优先级与状态的中文标签从现有常量导入，或在本文件内定义，并与 `filter-bar.tsx` 的 `PRIORITY_OPTIONS` / `STATUS_OPTIONS` 保持一致。顺手把 `filter-bar.tsx` 里的“清除筛选”链接改为调用 `clearFiltersHref`。

- [x] T026 [US2] 新建 `src/components/tasks/active-filters.tsx`（服务端组件，依赖 T025）：
  - **渲染条件**：`activeFilterItems` 为空时返回 `null`。
  - **结构**：渲染 `<ul aria-label="已生效的筛选条件" className="flex flex-wrap items-center gap-1.5 px-1">`。
  - **每项**：`<li><Link href={item.href} aria-label={\`移除筛选：${item.label}\`} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-selected pl-3 pr-2 text-meta hover:bg-hover">{item.label}<Icon name="x" size="sm" /></Link></li>`。
  - **末项**：`<Link href={clearFiltersHref(query)} className="min-h-11 … text-meta text-muted underline-offset-4 hover:underline">清除全部</Link>`。
  - **挂载**：在 `src/app/page.tsx` 的 `HomeContent` 中，于搜索框之后、项目副标题之前渲染 `<ActiveFilters query={query} tags={tags} />`。
- [x] T027 [US2] 改写 `src/components/composer/picker.tsx`（依赖 T013、T024）：
  - **新 prop**：`tooltip: string`，按钮加 `data-tooltip={tooltip}`。
  - **已设置状态**：`active` 时按钮加 `data-active=""`，图标 `text-foreground`，并在按钮右上角渲染 `<span aria-hidden className="absolute top-2 right-2 size-1.5 rounded-full bg-foreground" />`（按钮加 `relative`）。
  - **禁用**：保持 `disabled:opacity-40 disabled:cursor-not-allowed`。
  - **面板标题**：~~弹层顶部加标题行~~ 实现时取消：各面板已有分组标题（如“优先级”“标签（最多 10 个）”），再加会重复。
  - **调用处**：6 个 picker 依次传 `tooltip`：“截止时间”“重复”“提醒”“优先级”“标签”“项目”。
- [x] T028 [P] [US2] 给其余仅含图标的按钮/链接加 `data-tooltip`（文字与 `aria-label` 相同；含任务标题的名称只取动作部分）：
  - `src/components/shell/sidebar-toggle.tsx`：“打开侧栏”
  - `src/components/shell/sidebar-groups.tsx`：“新建项目”“新建标签”
  - `src/components/tasks/task-row.tsx`：“更多操作”
  - `src/components/tasks/subtask-list.tsx`：“上移”“下移”“删除子任务”
  - `src/components/shell/toast-region.tsx`：“关闭”
  - `src/components/composer/composer.tsx` 提交按钮：“添加任务”
- [x] T029 [US2] 改写 `src/components/tasks/filter-bar.tsx` 的触发按钮（依赖 T016）：
  - **筛选按钮**：描边胶囊 `min-h-11 rounded-full border border-border px-3 gap-1.5 text-body`。
    - 内容为 `<Icon name="list-filter" size="sm" />` + 文字。
    - < 640px 只显示图标 + 数字：用 `<span className="max-sm:sr-only">筛选</span>`，数字单独显示。可访问名称仍为“筛选”或“筛选（N）”，可在按钮上设 `aria-label`。
    - `count > 0` 时 `bg-selected border-transparent font-medium`。
  - **排序按钮**：同样胶囊；`aria-label` 保持“排序：{当前}”，≥ 640px 显示当前排序名。
  - **面板**：顶部标题行改用 `text-label`。
  - **动作区**：“应用”保留 `bg-primary`；“清除筛选”改为描边按钮。

**Checkpoint**: T022、T023 通过；US1 的测试仍通过。US2 可独立验收。

---

## Phase 5: User Story 3 - 更清晰的页面结构与入口 (Priority: P3)

**Goal**: 搜索、筛选、排序合并为列表工具栏且只有一个搜索框；移动端顶栏有新建入口；详情页可返回列表并保留滚动与筛选；弹层在移动端为底部面板、桌面端锚定。

**Independent Test**: 桌面与手机视口下完成“搜索任务 → 打开详情 → 修改截止时间 → 返回列表”：入口唯一，返回后滚动位置与筛选/搜索条件不变（quickstart §2 第 5、6 项）。

### Tests for User Story 3 ⚠️

- [x] T030 [P] [US3] 新建 `e2e/structure.spec.ts`：
  - **单一入口**：在 `/` 断言 `getByRole("searchbox", { name: "搜索任务" })` 恰好 1 个可见；侧栏内不再出现 link “新建任务”“搜索任务”。
  - **返回保留**：
    - 用 `createTask` 建 25 条任务，设置筛选 `?priority=low`（直接 `page.goto("/?priority=low")`）。
    - `window.scrollTo(0, document.body.scrollHeight)`，记录 `scrollY`。
    - 点最后一条任务的标题链接进入详情，点 link “返回列表”。
    - 断言 URL 仍含 `priority=low`，且 `scrollY` 与之前的差值 ≤ 4px。
  - **直接打开详情**：直接 `goto` 详情页后点“返回列表”，到达 `/`。
  - **底部面板**（仅 `mobile-chrome`、`mobile-safari`）：点“设置优先级”。断言弹层可见，且 `boundingBox().y + height` 与 `viewportSize().height` 相差 ≤ 1px，宽度等于视口宽度。点击弹层外的 backdrop 区域（如 `page.mouse.click(10, 10)`）后弹层隐藏。
  - **桌面锚定**（仅 `desktop-chrome`）：打开“设置优先级”后，弹层的 `y` 位于按钮上方或下方 24px 以内（不再是视口居中）。
  - **路由切换关闭弹层**：打开任务行“更多操作”菜单，点侧栏“回收站”，再浏览器后退，断言菜单不可见。
- [x] T031 [P] [US3] 修改 `e2e/layout.spec.ts` 的 “touch targets” 用例：
  - 新增 `await expectMinTouchTarget(page.getByRole("search").getByRole("button"))` 与对列表工具栏按钮（“筛选”“排序：…”）的检查。
  - 在设置一个筛选后检查 `getByRole("list", { name: "已生效的筛选条件" }).getByRole("link")` 高度 ≥ 44。
  - 移动端额外检查顶栏 link “新建任务”。

### Implementation for User Story 3

- [x] T032 [P] [US3] 新建 `src/components/ui/popover.ts`（`"use client"` 模块，research R5）：
  - **`useClosePopoverOnHide(id: string)`**：在 `useLayoutEffect` 的清理函数中执行 `const el = document.getElementById(id); if (el?.matches(":popover-open")) el.hidePopover();`。
  - **`anchorStyles(id: string)`**：返回 `{ trigger: { anchorName }, popover: { positionAnchor } }` 两个 `CSSProperties`。值为 `--a-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}`。若 TS 的 `CSSProperties` 不含这两个属性，用 `as React.CSSProperties` 并注释原因。
- [x] T033 [US3] 在 `src/app/globals.css` 重写 `.menu-popover`（依赖 T004）：
  - **默认（移动端 < 640px）**：
    - `position: fixed; inset: auto 0 0 0; margin: 0; width: 100%; max-width: none; max-height: 85dvh;`
    - `border-radius: 20px 20px 0 0; padding-bottom: max(1rem, env(safe-area-inset-bottom));`
    - `transform: translateY(100%)`，打开时 `translateY(0)`，200ms `ease-out`，配合 `@starting-style` 与 `overlay`/`display allow-discrete`。
    - `::before` 画 36×4px、`bg: var(--border-strong)`、居中的拖拽指示条（纯装饰）。
    - `.menu-popover::backdrop { background: rgb(0 0 0 / 0.4) }`。
  - **`@media (min-width: 640px)`**：
    - 恢复为浮层：`inset: auto; margin: auto; width: 18rem; border-radius: 16px;` 淡入 150ms，无 backdrop 遮罩（`background: transparent`）。
    - 再套 `@supports (position-area: bottom)`：`margin: 0; position-area: bottom span-right; position-try-fallbacks: flip-block, flip-inline; margin-top: 6px`。
  - **清理**：删除各组件弹层 class 中与此冲突的 `m-auto`、`w-72`、`w-80`、`w-64`、`w-56` 等宽度与外边距类。宽度差异改为通过 `--popover-width` 变量设置，例如 `style={{ "--popover-width": "20rem" }}`，CSS 中桌面宽度用 `width: var(--popover-width, 18rem)`。
- [x] T034 [US3] 让所有 `menu-popover` 使用锚定与 Activity 关闭（依赖 T032、T033）。每处都在触发按钮上展开 `style={anchorStyles(id).trigger}`，在弹层上展开 `style={{ ...anchorStyles(id).popover, … }}`，并在组件中调用 `useClosePopoverOnHide(id)`：
  - `src/components/composer/picker.tsx`
  - `src/components/tasks/filter-bar.tsx`：筛选、排序两个弹层
  - `src/components/tasks/task-row.tsx`：`TaskMenu`。该组件当前不是独立的 client 组件，hook 放在 `TaskRow` 内调用。
  - 菜单、链接点击后关闭的现有逻辑不变。
- [x] T035 [US3] 重排列表页结构，修改 `src/app/page.tsx` 与 `src/components/shell/top-bar.tsx`（依赖 T029）：
  - **TopBar**：props 改为 `{ title, subtitle?, leading?, actions? }`。
    - `leading` 默认 `<SidebarToggle />`。
    - `subtitle` 显示在 `h1` 下方，`text-meta text-muted`。
    - `actions` 放在右侧。
  - **列表工具栏**：`HomeContent` 不再把 `FilterBar` 放进 TopBar，改为在 `<main>` 顶部渲染：
    ```text
    <div className="flex items-center gap-2 px-1">
      <div className="min-w-0 flex-1"><SearchBox …/></div>
      <FilterBar …/>
    </div>
    ```
    其后依次为 `<ActiveFilters …/>`（若 US2 已完成）、`UndoBanner`、`TaskList`。
  - **项目副标题**：从 `<p>` 移到 `TopBar subtitle`，文案“已完成 X / 共 Y”与“ · 已归档”不变。
  - **搜索框**：`src/components/tasks/search-box.tsx` 的输入框保持 `min-h-11 rounded-full`，背景改为 `bg-selected border-transparent`，聚焦时 `focus:bg-surface focus:border-border-strong`。
  - **骨架**：`HomeSkeleton` 同步为“顶栏 + 工具栏占位（一个 `flex-1 h-11 rounded-full bg-selected` + 两个 `h-11 w-20 rounded-full bg-selected`）+ 列表骨架”。
- [x] T036 [US3] 移动端顶栏新建入口（依赖 T035）：
  - **`src/components/shell/nav-link.tsx`**：导出 `onSelect`，并新增 `export function NewTaskLink({ variant = "icon" }: { variant?: "icon" | "text" })`（client）。两种变体都是 `<Link href="/#composer" onClick={() => onSelect("/#composer")}>`：
    - `icon` 变体：`aria-label="新建任务" data-tooltip="新建任务" className="flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-hover lg:hidden"`，内容 `<Icon name="square-pen" />`。
    - `text` 变体（供 T041 空状态使用）：不隐藏，使用 `emptyActionClass` 的同款样式（`flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-body hover:bg-hover`），内容为 `<Icon name="plus" size="sm" />添加任务`。
  - **`src/app/page.tsx`**：在 `TopBar actions` 中渲染 `<NewTaskLink />`。
  - 确认桌面端（`lg:hidden`）不出现重复入口。
- [x] T037 [US3] 新建 `src/components/tasks/back-link.tsx`（`"use client"`，research R7）：
  - **`RememberListUrl()`**：在 `useEffect` 中把 `location.pathname + location.search` 写入 `sessionStorage["last-list-url"]`，返回 `null`。在 `src/app/page.tsx` 的 `HomeContent` 中渲染，依赖 `searchParams` 变化时更新，可用 `usePathname` + `useSearchParams` 作为依赖。
  - **`BackLink()`**：渲染 `<Link href="/" aria-label="返回列表" data-tooltip="返回列表" className="flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-hover"><Icon name="arrow-left" /></Link>`。
    - `onClick` 时，若 `sessionStorage["last-list-url"]` 存在且 `window.history.length > 1`，则 `event.preventDefault(); router.back();`。
    - 否则走默认链接。
  - **`src/app/tasks/[id]/page.tsx`**：`TaskDetailContent` 与 `TaskDetailSkeleton` 的 TopBar 改为 `leading={<BackLink />}`、`actions={<SidebarToggle />}`。
- [x] T038 [P] [US3] 侧栏分组层级与入口复核，修改 `src/components/shell/sidebar.tsx`：
  - 视图导航（今天/本周/全部/已延期/回收站/管理）、项目分组、标签分组之间用 `gap-3` 分隔。
  - 侧栏不放聚焦类快捷项，也不再需要导航区与视图区之间的 `border-t` 分隔线。
  - 侧栏 `nav` 滚动区底部保留 safe-area 内边距（现有）。

**Checkpoint**: T030、T031 通过；US1、US2 的测试仍通过。US3 可独立验收。

---

## Phase 6: User Story 4 - 有温度的空状态、加载与反馈 (Priority: P4)

**Goal**: 空列表、无结果、空回收站等有专门的空状态；加载占位与真实布局一致；提示条样式统一并带语义图标；勾选有短促动画。

**Independent Test**: 分别构造空列表、搜索无结果、空回收站、慢网络加载、删除任务、断网提交六种场景，逐一检查呈现（quickstart §2 第 7、8 项）。

### Tests for User Story 4 ⚠️

- [x] T039 [P] [US4] 新建 `e2e/states.spec.ts`：
  - **无结果**：`goto("/?q=不存在的关键词-<uniqueTitle>")`，断言文本“没有符合条件的任务。”与 link “清除筛选/搜索”可见。
  - **回收站**：`goto("/trash")`。E2E 共用一个数据库，回收站通常非空：先在页面上把回收站中的条目逐条“彻底删除”并确认，再断言“回收站是空的”可见。该用例放在 `test.describe.serial` 中，避免与其他用例并发写回收站。
  - “已延期为空”与“全部任务为空”依赖全局空库，无法在共享数据库的 E2E 中稳定构造，由 quickstart §2 第 7 项人工走查覆盖。
  - **删除 Toast**：创建任务后通过“更多操作 → 删除”删除，断言 `getByRole("status")` 内出现包含“已删除”的提示、其中有 button “撤销”，且提示内有一个 `svg`（语义图标）。点“撤销”后任务行重新出现。
  - **CLS**（仅 `desktop-chrome`、`mobile-chrome`）：
    - 先 `page.addInitScript` 注入 `window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: "layout-shift", buffered: true })`。
    - `goto("/")`，等待 `getByRole("list", { name: "任务" })` 可见后再等 500ms。
    - 断言 `__cls < 0.1`。

### Implementation for User Story 4

- [x] T040 [P] [US4] 新建 `src/components/ui/empty-state.tsx`（服务端可用，无 `"use client"`）：
  - **签名**：`EmptyState({ icon, title, description, action }: { icon: IconName; title: string; description?: string; action?: React.ReactNode })`。
  - **结构**：
    ```text
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-selected text-muted"><Icon name={icon} size="lg" /></span>
      <p className="text-body font-medium">{title}</p>
      {description && <p className="text-meta text-muted">{description}</p>}
      {action}
    </div>
    ```
  - **导出**：同时导出 `emptyActionClass = "flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-body hover:bg-hover"`。
- [x] T041 [US4] 改写 `src/components/tasks/task-list.tsx` 的空状态（依赖 T040；research R8 表格）：
  - **签名**：`TaskList` 增加可选 prop `view: "all" | "overdue" | "project"`，由 `src/app/page.tsx` 根据 `query` 传入：`query.project` 为 `"project"`；状态筛选恰为 `["overdue"]` 且无其他筛选为 `"overdue"`；其余为 `"all"`。
  - **分支**：
    - `filtered && view !== "overdue"`：`EmptyState icon="search" title="没有符合条件的任务。"`，action 为原“清除筛选/搜索”链接，文案与 href 不变，使用 `emptyActionClass`。
    - `view === "overdue"`：`EmptyState icon="circle-check" title="没有已延期的任务" description="一切都在按计划进行"`。
    - `view === "project"`：`EmptyState icon="folder" title="这个项目还没有任务"`，action 为 `<NewTaskLink variant="text" />`（T036），它是 client 组件，可在服务端组件中直接渲染。
    - `all`：`EmptyState icon="circle-check" title="还没有任务" description="在下方输入框写下第一件要做的事"`，action 同上。
  - “没有未完成的任务”分支改为 `text-meta text-muted`，居中。
- [x] T042 [P] [US4] 改写 `src/components/tasks/trash-list.tsx` 的空列表分支，改为 `<EmptyState icon="trash-2" title="回收站是空的" description="删除的任务会在这里保留 30 天" />`（依赖 T040）。若空状态当前由 `src/app/trash/page.tsx` 渲染，则在该处修改。
- [x] T043 [P] [US4] 骨架屏与真实布局对齐（research R9）：
  - **`src/components/tasks/task-list.tsx` 的 `TaskListSkeleton`**：每行为 `<li className="flex h-[52px] items-center gap-3 px-3"><span className="size-5 rounded-full bg-selected" /><span className="h-3.5 w-2/3 rounded bg-selected" /></li>`，共 4 行，保留 `aria-busy` 与 `aria-label="加载中"`，`animate-pulse`。
  - **`src/app/tasks/[id]/page.tsx` 的 `TaskDetailSkeleton`**：块高度与 `TaskDetailForm` 首屏的标题输入框、备注区一致。
  - **`src/components/shell/sidebar-groups.tsx` 的 `SidebarGroupsSkeleton`**：改为 3 条 `h-11` 的条目占位。
- [x] T044 [US4] Toast 语义图标与动效（research R10，依赖 T018）：
  - **`src/components/shell/toast-region.tsx`**：
    - `ToastInput` 新增可选 `icon?: IconName`。
    - `ToastItem` 在文字左侧渲染 `<Icon name={toast.icon ?? (toast.tone === "alert" ? "circle-alert" : undefined)} size="sm" />`（无图标时不渲染）；alert 的图标与文字为 `text-danger`。
    - 卡片加 `toast-enter` class；在 `globals.css` 中用 `@starting-style` 实现 150ms 淡入 + `translateY(-4px)`。
  - **调用处**：
    - `src/components/tasks/task-row.tsx` 的 `toastDeleted` 传 `icon: "trash-2"`。
    - `src/components/reminders/reminder-center.tsx` 传 `icon: "bell"`。
    - `grep -rn "showToast(" src` 找出其余调用（如离线守卫、失败提示），按语义传 `circle-alert` 或 `check`。
- [x] T045 [P] [US4] 勾选动画（research R13）：
  - **`src/app/globals.css`**：新增 `.check-draw path { stroke-dasharray: 24; stroke-dashoffset: 24; animation: check-draw 150ms ease-out forwards }` 与对应 `@keyframes`（`to { stroke-dashoffset: 0 }`）。现有 `prefers-reduced-motion` 规则会把时长归零。
  - **`src/components/tasks/task-row.tsx`**：已完成复选的 `<Icon name="check">` 加 `className="check-draw"`。
  - **`src/components/tasks/subtask-list.tsx`**：已完成子任务复选的 `<Icon name="check">` 加 `className="check-draw"`。

**Checkpoint**: T039 通过；US1–US3 的测试仍通过。全部用户故事可独立验收。

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 跨故事的收尾、全量回归与文档

- [x] T046 [P] 在 `CLAUDE.md` 的“规则”列表中追加两条：
  - “图标只用 `src/components/ui/icon.tsx` 的 `<Icon>`，禁止表情或 Unicode 符号字符作图标（`glyph-audit.test.ts` 守护）”
  - “颜色/字号只用 `globals.css` 的语义 token（见 specs/002-visual-redesign/data-model.md）”
- [x] T047 [P] 复核 [contracts/ui-shell.md](./contracts/ui-shell.md) 与实现一致：逐条核对“新增/变更”行的可访问名称，与实现不符的一律以契约为准修正实现。
- [x] T048 运行 `pnpm format`、`pnpm check`、`pnpm build`，修复全部问题。确认构建没有 blocking-route 报错（`TooltipLayer`、`RememberListUrl` 为 client 组件，不读取未缓存数据）。
- [x] T049 运行 `pnpm test:e2e`（desktop-chrome / Pixel 7 / iPhone 15 + isolated），确认全部通过。既有 E2E 只允许有 T019 列出的文案断言改动（`git diff --stat e2e/` 核对）。
- [x] T050 按 [quickstart.md](./quickstart.md) §2 完成 11 项人工走查（浅色/深色 × 桌面/375px）。记录发现的问题并修复，重点检查：
  - 200% 字号
  - 减少动态效果
  - 无 JS（DevTools 禁用 JavaScript 后新建、完成、删除、筛选应用、移除已生效条件、返回列表）
- [ ] T051 按 quickstart.md §3 准备可用性测试记录表（SC-002 ~ SC-004），写入 `specs/002-visual-redesign/usability.md`。先在 `main` 上测旧版基线，再测新版，记录结果。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：无依赖，可立即开始。
- **Foundational（Phase 2）**：依赖 Setup。T004 → T005 串行；T003、T006 可与 T004 并行。**阻塞所有用户故事**。
- **US1（Phase 3）**：依赖 Foundational。
- **US2（Phase 4）**：依赖 Foundational。与 US1 有文件重叠（`picker.tsx`、`filter-bar.tsx`、`toast-region.tsx`、`task-row.tsx` 等），**建议在 US1 之后进行**。T027 依赖 T013，T029 依赖 T016。
- **US3（Phase 5）**：依赖 Foundational。T035 依赖 T029（筛选按钮已是胶囊）；T034 修改的文件与 US1/US2 重叠，**建议在 US2 之后进行**。
- **US4（Phase 6）**：依赖 Foundational；T044 依赖 T018，T041 的 action 复用 T036 的入口。**建议最后进行**。
- **Polish（Phase 7）**：依赖所有目标用户故事完成。

### User Story Dependencies

- **US1 (P1)**：只依赖 Foundational。是 MVP，单独交付即可解决“AI 味、不好看”的核心诉求。
- **US2 (P2)**：功能上独立（Tooltip、已生效条件可单独验收）；文件上在 US1 之后改动更顺。
- **US3 (P3)**：功能上独立；`ActiveFilters` 的放置位置在 US2 未完成时直接省略。
- **US4 (P4)**：功能上独立；`EmptyState` 不依赖其他故事。

### Within Each User Story

- 测试先写，并确认失败（T007/T008、T022/T023、T030/T031、T039）。
- 视觉原语（`ui/*`）→ 组件改写 → 页面装配。
- 每个故事完成后跑 `pnpm check` 与该故事的 E2E，再进入下一个故事。

### Parallel Opportunities

- Phase 2：T003、T006 与 T004 并行。
- US1：T007、T008 并行；T009–T021 改动的文件互不重叠，**全部可并行**。
- US2：T022、T023、T024、T028 并行；T025 → T026 串行；T027、T029 在各自依赖完成后可并行。
- US3：T030、T031、T032、T038 并行；T033 → T034 串行；T035 → T036 串行；T037 可与 T034 并行。
- US4：T039、T040、T043、T045 并行；T041、T042 在 T040 之后并行。

---

## Parallel Example: User Story 1

```bash
# 先并行写测试：
Task: "T007 新建 src/components/glyph-audit.test.ts（源码字符图标扫描）"
Task: "T008 新建 e2e/visual.spec.ts（渲染文本审计 + axe 浅/深）"

# 测试就位后，按文件并行替换图标：
Task: "T009 src/components/shell/sidebar.tsx 图标与品牌标志"
Task: "T013 src/components/composer/picker.tsx 与 6 个 picker 的 icon"
Task: "T015 src/components/tasks/task-row.tsx 复选、次要信息、菜单"
Task: "T017 src/components/tasks/subtask-list.tsx"
Task: "T019 due-fields 预览文案、reminder-center 文案及两处 E2E 断言"
Task: "T021 icon.svg / apple-icon.tsx / manifest.ts"
```

## Parallel Example: User Story 3

```bash
Task: "T030 新建 e2e/structure.spec.ts"
Task: "T031 修改 e2e/layout.spec.ts 触控检查"
Task: "T032 新建 src/components/ui/popover.ts"
Task: "T038 src/components/shell/sidebar.tsx 分组层级"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. 完成 Phase 1 Setup、Phase 2 Foundational（token + Icon）。
2. 完成 Phase 3 US1：全部字符图标替换、层级与对比度、品牌标志。
3. **停下验收**：T007、T008 通过，既有 E2E 全绿，按 quickstart §2 第 1、2 项人工走查。
4. 可单独提 PR 合入。这一步已解决“AI 味太重、不好看”的首要问题。

### Incremental Delivery

1. Setup + Foundational → token 与图标就绪。
2. US1 → 视觉统一（MVP，可发布）。
3. US2 → 控件可读性：Tooltip、已设置状态、已生效条件（可发布）。
4. US3 → 结构优化：工具栏合并、返回保留、底部面板（可发布）。
5. US4 → 空状态、骨架、Toast、动效（可发布）。
6. Polish → 全量回归、人工走查、可用性测试。

每个故事都不破坏前一个故事的测试；每个阶段结束都跑 `pnpm check` 与对应 E2E。

---

## Notes

- [P] 任务 = 不同文件、无未完成依赖。
- [Story] 标签把任务映射到 spec.md 的用户故事，便于追溯。
- 不改业务逻辑：任何任务如果需要改 `src/features/**/actions.ts`、`queries.ts` 或 `src/db/`，说明偏离了范围，应停下确认。
- 既有 E2E 的可访问名称是接口，不得为迁就实现而修改（宪章 III）。
- 每完成一个任务或一组逻辑相关的任务就提交一次。
