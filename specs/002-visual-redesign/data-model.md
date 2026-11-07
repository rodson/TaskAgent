# 设计模型：视觉与交互重设计

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

本功能**不新增或修改任何业务数据**，不涉及数据库 schema 与迁移。本文件记录 spec「Key Entities」中的三类设计概念：设计基调（token）、图标集、界面状态。它们是实现与测试的唯一依据。

---

## 1. 设计基调（Design Tokens）

全部定义在 `src/app/globals.css`：`:root` 与 `@media (prefers-color-scheme: dark)` 各一组，通过 `@theme inline` 暴露为 Tailwind 工具类。组件只能使用这些语义 token，不得写死色值（宪章「技术约束」）。

### 颜色

| Token                  | 浅色            | 深色                   | 用途                                    | 对比度约束（tokens.test.ts）        |
| ---------------------- | --------------- | ---------------------- | --------------------------------------- | ----------------------------------- |
| `--background`         | #ffffff         | #212121                | 主内容区背景                            | —                                   |
| `--sidebar`            | #f9f9f9         | #181818                | 侧栏背景                                | —                                   |
| `--surface`            | #ffffff         | #2f2f2f                | Composer、弹层、卡片、toast             | —                                   |
| `--foreground`         | #0d0d0d         | #ececec                | 正文、图标默认色                        | 对 background/sidebar/surface ≥ 4.5 |
| `--muted`              | #5d5d5d         | #b4b4b4                | 次要信息、分组标题、未激活图标、占位符  | 对 background/sidebar/surface ≥ 4.5 |
| `--border`             | #e5e5e5         | #3a3a3a                | 装饰性分隔线、卡片描边                  | 不约束（装饰性）                    |
| `--border-strong`      | #8f8f8f         | #8a8a8a                | 复选圆、输入框、未选中的复选/单选框边界 | 对 background/surface ≥ 3           |
| `--hover`              | rgb(0 0 0 / 5%) | rgb(255 255 255 / 7%)  | 悬停叠加层（仅增强）                    | —                                   |
| `--selected`           | rgb(0 0 0 / 8%) | rgb(255 255 255 / 10%) | 当前导航项、已激活筛选按钮、按下态      | —                                   |
| `--primary`            | #0d0d0d         | #ffffff                | 主按钮（发送、应用、确认）              | primary-foreground 对 primary ≥ 4.5 |
| `--primary-foreground` | #ffffff         | #0d0d0d                | 主按钮文字/图标                         | —                                   |
| `--danger`             | #d92d20         | #f97066                | 已延期、删除、错误                      | 对 background/surface ≥ 4.5         |
| `--tooltip`            | #0d0d0d         | #0d0d0d                | 文字提示背景                            | tooltip-foreground 对 tooltip ≥ 4.5 |
| `--tooltip-foreground` | #ffffff         | #ffffff                | 文字提示文字                            | —                                   |
| `--ring`               | foreground 40%  | foreground 40%         | 键盘焦点轮廓                            | —                                   |

- 移除 `--surface-hover`，改用 `--hover` / `--selected` 叠加层（R3）。迁移规则：
  - `hover:bg-surface-hover` → `hover:bg-hover`
  - `aria-[current=page]:bg-surface-hover` → `bg-selected`
  - 骨架屏 `bg-surface-hover` → `bg-selected`
- 深色 `--surface` 由 #303030 调为 #2f2f2f，与 ChatGPT 深色一致。`--sidebar` 调为 #181818，加大与主区的层次差。

### 排版

| Token（`@theme`） | 字号 / 行高 / 字重  | 用途                                         |
| ----------------- | ------------------- | -------------------------------------------- |
| `text-title`      | 16px / 24px / 600   | 顶栏页面标题、详情页任务标题                 |
| `text-body`       | 15px / 22px / 400   | 任务标题、导航项、菜单项、按钮               |
| `text-meta`       | 13px / 18px / 400   | 任务行次要信息、chip、toast 说明、空状态说明 |
| `text-label`      | 12px / 16px / 500   | 侧栏分组标题、弹层分组标题                   |
| （输入框）        | 16px（`text-base`） | 所有 input/textarea，防止 iOS 缩放（宪章 I） |

### 形状、阴影与间距

| 元素                   | 圆角                     | 阴影/描边                                                                   |
| ---------------------- | ------------------------ | --------------------------------------------------------------------------- |
| 导航项、菜单项、任务行 | 10px（`rounded-[10px]`） | 无                                                                          |
| 按钮（图标、胶囊）     | 圆形 / `rounded-full`    | 次要按钮 `border-border`                                                    |
| 弹层（桌面）           | 16px                     | `--border` 描边 + `shadow-popover`（0 8px 24px rgb(0 0 0 / 12%)；深色 40%） |
| 底部面板（移动）       | 顶部 20px                | 同上 + backdrop rgb(0 0 0 / 40%)                                            |
| Composer               | 28px                     | `--border` 描边 + 0 2px 12px rgb(0 0 0 / 6%)                                |
| Toast                  | 14px                     | 同弹层                                                                      |

间距只使用 Tailwind 刻度 1、2、3、4、6、8（4–32px）。内容列宽保持 `max-w-3xl`，桌面侧栏宽 260px。

---

## 2. 图标集

实现见 `src/components/ui/icon.tsx`（R1/R2）：`<Icon name="calendar" size="md|sm" filled? />`，默认 `aria-hidden`。图标名采用 Lucide 名称。下表同时是 SC-001 的替换清单，左列为现状。

| 含义                 | 现状字符 | 图标 `name`                                   | 尺寸               | 出现位置                                 |
| -------------------- | -------- | --------------------------------------------- | ------------------ | ---------------------------------------- |
| 新建任务             | ✎        | `square-pen`                                  | md                 | 移动端顶栏                               |
| 搜索                 | ⌕        | `search`                                      | md                 | 列表工具栏搜索框                         |
| 全部任务             | ▣        | `list-todo`                                   | md                 | 侧栏                                     |
| 已延期               | ◷        | `clock-alert`                                 | md / sm            | 侧栏；任务行状态徽标                     |
| 回收站 / 删除        | 🗑        | `trash-2`                                     | md / sm            | 侧栏；任务菜单“删除”；toast              |
| 管理                 | ⚙        | `settings-2`                                  | md                 | 侧栏                                     |
| 项目                 | 📁       | `folder`                                      | md / sm            | 侧栏项目；Composer 工具栏与 chip；任务行 |
| 已归档项目           | 🗄        | `archive`                                     | md                 | 侧栏归档分组                             |
| 标签                 | #        | `hash`                                        | md / sm            | 侧栏标签；Composer 工具栏与 chip；任务行 |
| 新建（分组）         | +        | `plus`                                        | md                 | 侧栏“新建项目/标签”                      |
| 打开侧栏             | ≡（SVG） | `panel-left`                                  | md                 | 顶栏                                     |
| 返回列表             | —        | `arrow-left`                                  | md                 | 详情页顶栏（新增）                       |
| 筛选                 | ⚲        | `list-filter`                                 | md                 | 列表工具栏                               |
| 排序                 | ⇅        | `arrow-up-down`                               | md                 | 列表工具栏                               |
| 当前选中             | ✓        | `check`                                       | sm                 | 排序菜单                                 |
| 截止时间             | 📅       | `calendar`                                    | md / sm            | Composer 工具栏与 chip                   |
| 重复                 | 🔁       | `repeat`                                      | md / sm            | Composer 工具栏与 chip；任务行           |
| 提醒                 | 🔔 / ⏰  | `bell`                                        | md / sm            | Composer 工具栏与 chip；提醒 toast       |
| 优先级（高）         | ⚑        | `flag`（filled）                              | sm                 | 任务行；Composer chip                    |
| 优先级（中）/ 工具栏 | ⚐ / ⚑    | `flag`                                        | md / sm            | 任务行；Composer 工具栏                  |
| 发送                 | ↑（SVG） | `arrow-up`                                    | md                 | Composer 提交                            |
| 更多操作             | ⋯        | `ellipsis`                                    | md                 | 任务行                                   |
| 关闭 / 清除          | ✕        | `x`                                           | sm                 | chip；toast；已生效筛选 chip；删除子任务 |
| 展开分组             | ▸        | `chevron-right`                               | sm                 | “已完成（N）”；侧栏“已归档”              |
| 完成勾选             | ✓        | `check`（在实心圆内）                         | sm                 | 任务行；子任务                           |
| 上移 / 下移          | ↑ / ↓    | `arrow-up` / `arrow-down`                     | sm                 | 子任务排序                               |
| 恢复                 | —        | `rotate-ccw`                                  | sm                 | 回收站“恢复”                             |
| 失败 / 离线          | —        | `circle-alert` / `wifi-off`                   | sm                 | 错误 toast；离线横幅                     |
| 空状态               | —        | `circle-check`、`search`、`folder`、`trash-2` | 24px（空状态专用） | 空状态（R8）                             |

规则：

- 图标颜色只继承 `currentColor`；未激活工具按钮为 `--muted`，激活为 `--foreground`。
- 仅含图标的按钮必须有 `aria-label` 与 `data-tooltip`（FR-008）。
- 带文字的按钮中，图标位于文字左侧，间距 `gap-1.5`（sm）或 `gap-2`（md）。
- 文本中的 `·` 只作为排版分隔符，不属于图标；`→` 不再使用。

---

## 3. 界面状态

### 交互状态（FR-009）

| 状态                              | 视觉表达                                        | 非颜色线索                              |
| --------------------------------- | ----------------------------------------------- | --------------------------------------- |
| 默认                              | 透明背景，图标 `--muted` 或文字 `--foreground`  | —                                       |
| 悬停（仅 `@media (hover:hover)`） | `bg-hover`                                      | —                                       |
| 按下                              | `bg-selected`                                   | —                                       |
| 键盘聚焦                          | 2px `--ring` 外轮廓，偏移 2px                   | 轮廓                                    |
| 选中 / 当前                       | `bg-selected` + 字重 500；图标转 `--foreground` | 字重；`aria-current` / `aria-pressed`   |
| 已设置（Composer 工具按钮）       | 图标转 `--foreground` + 右上角 6px 圆点         | 圆点；输入框上方的 chip 文字            |
| 生效（筛选按钮）                  | `bg-selected` + 文字“筛选 2”                    | 数字                                    |
| 禁用                              | 不透明度 40%，`cursor: not-allowed`             | `disabled` 属性；“需先设置具体时刻”说明 |

### 任务行信息排布（FR-012）

```text
┌──┬───────────────────────────────────────────┬──┐
│○ │ 任务标题（text-body，最多两行，超出省略）      │⋯ │
│  │ ⚑高 · ◷已延期 · 今天 18:00 · 2/4 · ↻ · 📁搬家 · #工作 │  ← text-meta、--muted，单行可换行
└──┴───────────────────────────────────────────┴──┘
（示意图中的字符仅用于示意，实际为对应线性图标）
```

次要信息的固定顺序：

1. 优先级（高/中）
2. 状态（进行中/已延期）
3. 截止时间
4. 进度
5. 重复
6. 项目
7. 标签

规则：

- 已延期的状态徽标与截止时间用 `--danger`。
- 非默认值才显示，规则沿用 001 的 FR-017。

### 界面状态组件

| 组件            | 构成                                                                        | 规则                                                              |
| --------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `EmptyState`    | 48px 圆形底 + 24px 图标、标题（text-body/500）、说明（text-meta）、可选操作 | 场景与文案见 research R8                                          |
| 骨架屏          | 与真实元素同尺寸的 `bg-selected` 块                                         | 首屏 CLS < 0.1（R9）                                              |
| Toast           | 图标 + 文字 + 可选操作 + 关闭                                               | 顶部居中，最多同时 3 条，`status`/`alert` 两个 live region（R10） |
| Tooltip         | `--tooltip` 底，text-meta，圆角 6px，内边距 4×8px                           | 400ms 延迟，`aria-hidden`（R4）                                   |
| 底部面板 / 浮层 | 标题行（text-label）+ 内容 + 可选底部操作                                   | < 640px 底部面板，≥ 640px 锚定浮层（R5）                          |
