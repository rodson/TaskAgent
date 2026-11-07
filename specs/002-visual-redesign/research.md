# Phase 0 Research：视觉与交互重设计

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

现状走查结论（源码 + 截图）：界面中共有 **20 余处**由表情或 Unicode 字符充当的图标，分布在 `shell/`（sidebar、sidebar-groups、toast-region）、`composer/`（composer、chip、5 个 picker）、`tasks/`（task-row、filter-bar、search-box、completed-group、subtask-list）与 `reminders/reminder-center`；侧栏开关与发送按钮已是内联 SVG，但描边粗细与其他位置不一致。配色变量已是中性灰阶，问题集中在图标、状态层、层级与若干交互细节。

---

## R1 图标来源：内联 SVG 图标集（采用 Lucide 路径），不引入图标依赖

- **Decision**：新建 `src/components/ui/icon.tsx`，以 `name → SVG 子元素` 的映射表内联约 35 个图标，路径取自 Lucide（ISC 许可，文件头保留版权声明）。统一 `viewBox="0 0 24 24"`、`fill="none"`、`stroke="currentColor"`、`stroke-width=1.75`、圆角端点；颜色只继承 `currentColor`。组件不带 `"use client"`，服务端与客户端组件都可直接使用。
- **Rationale**：宪章 V 要求新增运行时依赖须说明“现有技术栈为何无法满足”。内联 SVG 完全可以满足，而且只需约 35 个图标、总计约 4 KB。Lucide 线条风格克制、几何统一，是 ChatGPT、Vercel、shadcn 等产品常用的风格基础，最符合“中性、专业”的目标。不依赖系统表情字体，各平台渲染一致（FR-003）。
- **Alternatives considered**：
  - `lucide-react` 依赖：使用便利，但违反宪章 V 的“优先现有能力”，并且以后升级还会带入不需要的 API。
  - SVG sprite（`public/icons.svg` + `<use href>`）：多一次网络请求，首屏可能闪烁；无 JS 时也不比内联更好。
  - Material Symbols 字体：需要加载图标字体，字体加载完成前会显示连字文本，正是要消除的“字符拼图标”问题。
  - 自绘全套图标：成本高，质量难以保证。

## R2 尺寸与描边规格

- **Decision**：两档尺寸——`md` 20px（导航、工具栏、按钮），`sm` 16px（任务行次要信息、chip、菜单内标记）。两档统一使用 `stroke-width=1.75`。图标作为 flex 子项，与文字 `items-center` 对齐，不靠 `vertical-align` 微调。“实心”只用于两处语义：已完成勾选圆，以及优先级“高”的旗标。
- **Rationale**：ChatGPT/Claude 界面的线性图标都在 1.5–2 之间，1.75 在 16/20px 下视觉重量与 14–15px 中文正文接近。只保留两档尺寸，是为了防止各处随意取值（FR-002）。
- **Alternatives considered**：Lucide 默认的 2px 描边在 20px 下偏粗，与中文细笔画不协调；三档及以上尺寸没有必要。

## R3 颜色与状态层

- **Decision**：保留现有中性灰阶，并做三处修正：
  1. **状态层改为半透明叠加**：`--hover`（浅色 `rgb(0 0 0 / 5%)`，深色 `rgb(255 255 255 / 7%)`）与 `--selected`（浅色 8%，深色 10%）。这样在背景、侧栏、弹层任何表面上都可见。现状深色模式下 `--surface`（#303030）与 `--surface-hover`（#2f2f2f）几乎相同，弹层内悬停没有反馈。
  2. **新增 `--border-strong`**：浅色 #8f8f8f，深色 #8a8a8a。用于“边界本身就是识别依据”的控件（任务复选圆、详情页输入框、未选中的复选框/单选框），与背景对比度 ≥ 3:1（FR-006）。卡片、分隔线等装饰性边界继续用 `--border`，不受 3:1 限制（WCAG 1.4.11 只约束识别控件所需的边界）。
  3. **新增 `--tooltip` / `--tooltip-foreground`**：两种模式都用近黑底白字，与 ChatGPT 一致。
- 彩色只保留 `--danger`（浅色 #d92d20 对白 4.8:1，深色 #f97066 对 #212121 5.8:1），用于“已延期”、删除与错误文字（FR-004）。应用图标从蓝色改为黑白，使品牌与界面同一基调（FR-007，见 R11）。
- **Rationale**：叠加式状态层是 Material 3 与 ChatGPT 的通行做法，可以避免为每种表面各定义一套 hover 色。
- **Alternatives considered**：为每种表面分别定义 hover 色（变量数量翻倍，易遗漏）；所有边界统一加深到 3:1（界面变“重”，与参考产品的轻盈感相悖）。

## R4 文字提示（Tooltip）：全局单例 + 事件委托

- **Decision**：图标按钮加 `data-tooltip="截止时间"`（与 `aria-label` 并存）。在 `layout.tsx` 挂一个客户端组件 `TooltipLayer`：
  - 在 `document` 上监听 `pointerover`/`pointerout`（仅 `pointerType === "mouse"`）与 `focusin`/`focusout`（仅在 `:focus-visible` 时）。
  - 延迟 400ms 后，把唯一的 `popover="manual"` 提示元素定位到目标上方（空间不足时放到下方），按 `getBoundingClientRect` 计算并水平夹在视口内。
  - 提示元素 `aria-hidden`，可访问名称仍由 `aria-label` 提供，读屏不会重复朗读。
  - 按 `Escape`、滚动、点击时隐藏。
- **Rationale**：纯 CSS 的 `::after` 提示会被 Composer 工具栏的 `overflow-x-auto` 容器裁掉；`popover="hint"` + `interestfor` 仅较新 Chromium 支持。单例 + 事件委托约 60 行，零依赖；无 JS 时只是没有提示，按钮仍可用（FR-008，宪章 IV）。触屏设备不显示悬停提示，依靠 chip 文字与面板标题说明含义。
- **Alternatives considered**：原生 `title` 属性（延迟长、样式不可控，读屏可能重复朗读）；每个按钮各挂一个 popover（DOM 数量膨胀，Composer 中 6 个按钮 × 多个保留路由）。

## R5 弹出层：移动端底部面板，桌面端锚定浮层

- **Decision**：继续使用原生 `popover="auto"`（无 JS 可打开、Esc 与点击外部关闭），只改 `.menu-popover` 样式：
  - **< 640px**：底部面板。`inset: auto 0 0 0`，宽 100%，顶部圆角 20px，顶部有拖拽指示条（纯装饰），`padding-bottom: max(1rem, env(safe-area-inset-bottom))`，`max-height: 85dvh`；从下方滑入 200ms；`::backdrop` 半透明遮罩，点遮罩关闭。
  - **≥ 640px**：锚定浮层。在 `@supports (position-area: bottom)` 中，触发按钮设 `anchor-name`，弹层设 `position-anchor`，并使用 `position-area` 与 `position-try-fallbacks: flip-block, flip-inline`。不支持锚定定位的浏览器回退为当前的视口居中，功能不受影响。
  - `anchor-name` 由弹层 id 生成合法的 dashed-ident（`useId` 产生的字符需要转义或替换）。
  - 所有弹层统一圆角、阴影、内边距与标题行（FR-013）。
- **Activity 注意事项**：开启 `cacheComponents` 后，离开的路由会被 `<Activity>` 隐藏而不卸载（见 `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`）。打开着的 popover 会被一起“冻结”，返回后仍处于打开状态。为此在 `src/components/ui/popover.ts` 新增 `useClosePopoverOnHide(id)`，在 `useLayoutEffect` 清理函数中调用 `hidePopover()`，所有菜单与选择面板统一使用。
- **Rationale**：底部面板是移动端菜单的惯例（iOS action sheet、Google Material bottom sheet、ChatGPT 移动端），拇指可达；桌面锚定浮层能保持操作上下文，避免“弹窗跳到屏幕中央”的割裂感。
- **Alternatives considered**：`<dialog>`（无 JS 无法打开，违反宪章 IV）；JS 计算定位（Floating UI 等，新增依赖，且无 JS 时不可用）。

## R6 列表页结构：搜索、筛选、排序合并为一条工具栏

- **Decision**：
  - **顶栏**只保留：侧栏开关、视图标题（项目视图在标题下显示进度副标题）；移动端右侧加一个“新建任务”图标按钮，聚焦 Composer（桌面端列表页底部常驻 Composer，不重复显示）。
  - **顶栏下方是列表工具栏**：`[⌕ 搜索任务 ____ ]  [筛选 (2)]  [排序 ↕]`。搜索框占满剩余宽度；“筛选”是带图标和文字的描边胶囊按钮，生效时变为实心浅灰底并显示数量；“排序”在桌面显示当前排序名，移动端只显示图标，`aria-label` 仍为“排序：截止时间”。
  - **有筛选条件生效时**，工具栏下方显示一行“已生效条件”chip（如“高 ✕”“工作 ✕”），每个 chip 是去掉该条件的 `<Link>`，末尾是“清除全部”。服务端渲染，无 JS 可用（FR-011）。
  - **侧栏只保留导航**：移除“新建任务”“搜索任务”两个聚焦快捷项；搜索框是唯一的搜索入口（FR-015）。旧的 `/?focus=search` 参数不再生成，作为未知参数被忽略。
- **Rationale**：现状下筛选、排序在顶栏右侧是 13px 灰字，不像按钮；搜索框单独占一行，三者割裂。合并后形成 Todoist、Linear、Google Tasks 常见的“搜索 + 视图控制”一行，层级清楚，360px 下也放得下（搜索框可伸缩，筛选/排序在窄屏只显示图标 + 数量）。
- **Alternatives considered**：ChatGPT 式“搜索弹窗”（需要 JS 才能打开，并且要另做结果列表，超出范围）；搜索收起成图标、点开再展开（多一步操作，无 JS 时需要额外降级）。

## R7 任务详情返回：`router.back()` 优先，链接兜底

- **Decision**：详情页顶栏的左侧按钮改为“返回”（`arrow-left` 图标，`aria-label="返回列表"`），实现为 `<Link href="/">`。点击时，如果上一条历史记录是应用内的列表页，就阻止默认跳转并调用 `router.back()`。列表页挂载时，在 `sessionStorage` 写入当前列表 URL，详情页据此判断。
- **Rationale**：在 `cacheComponents` 下，列表路由被 `<Activity>` 保留，后退可完整恢复滚动位置、筛选/搜索条件与展开的“已完成”分组（FR-016），无需自建滚动恢复。直接打开详情链接时（没有应用内上一页），链接兜底到 `/`，无 JS 时同样可用。
- **Alternatives considered**：把列表查询串编码进详情 URL 的 `?from=`（污染 URL，分享链接不干净）；自行记录 `scrollY` 再恢复（`Activity` 已提供，重复实现）。

## R8 空状态

- **Decision**：新增 `EmptyState` 组件（图标放在 48px 浅灰圆形里，下方是一行标题、一行说明，可选一个操作按钮），垂直居中于列表区域。按场景区分：

  | 场景            | 图标           | 标题 / 说明                                     | 操作                        |
  | --------------- | -------------- | ----------------------------------------------- | --------------------------- |
  | 全部任务为空    | `circle-check` | “还没有任务” / “在下方输入框写下第一件要做的事” | “添加任务”（聚焦 Composer） |
  | 筛选/搜索无结果 | `search`       | “没有符合条件的任务。” / 当前条件摘要           | “清除筛选/搜索”             |
  | 已延期视图为空  | `circle-check` | “没有已延期的任务” / “一切都在按计划进行”       | —                           |
  | 项目视图为空    | `folder`       | “这个项目还没有任务” / —                        | “添加任务”                  |
  | 回收站为空      | `trash`        | “回收站是空的” / “删除的任务会在这里保留 30 天” | —                           |

- 现有 E2E 断言的文案“没有符合条件的任务。”保持不变（FR-018）。

## R9 加载占位与布局稳定

- **Decision**：`TaskListSkeleton` 改为模拟真实行：左侧 20px 圆、标题条、次要信息短条，行高与真实任务行一致（单行标题行 52px）。工具栏占位与真实工具栏同高。Composer 占位已与真实尺寸一致，保持不变。动画用低对比的 `animate-pulse`，`prefers-reduced-motion` 时静止。
- **验证**：E2E 在 Chromium 项目中用 `PerformanceObserver({ type: "layout-shift", buffered: true })` 累计首屏 CLS，断言 < 0.1（SC-007）。WebKit 不支持该 API，跳过。

## R10 提示条（Toast）

- **Decision**：位置维持顶部居中（底部被 Composer 占用，避免遮挡输入框，FR-020），样式统一为：表面色卡片 + 细边框 + 柔和阴影，左侧语义图标，右侧文字操作按钮和关闭图标按钮。`ToastInput` 新增可选 `icon` 字段：
  - 提醒：`bell`
  - 删除/撤销：`trash`
  - 失败/离线：`circle-alert`，`--danger` 色
  - 成功：`check`
- 出现动画为淡入加轻微下移 150ms。
- 文案去掉字符图标：提醒由 `⏰ 标题 · 截止 …` 改为 `标题 · 截止 …`，前面是 `bell` 图标。由于 E2E 按文本 `⏰ ${title}` 过滤提醒，相应断言改为匹配 `${title} · 截止`，断言的语义（该提醒出现）不变。
- **Alternatives considered**：Material snackbar 式的反色深底（两种模式下对比都很强烈，但与 ChatGPT 的“轻”基调不符）。

## R11 产品标识与应用图标

- **Decision**：设计一个单色标志：圆角方形（squircle），内含一个“圆圈 + 对勾”，象征任务完成。
  - 侧栏顶部：24px 标志 + “TaskAgent”（15px / 600）。
  - `icon.svg`：黑底白勾，并内嵌 `@media (prefers-color-scheme: dark)` 切换为白底黑勾。
  - `apple-icon.tsx`：黑底白勾。
  - `manifest.ts`：`theme_color`、`background_color` 改为与界面一致的 #ffffff / #212121。
- **Rationale**：现有蓝底图标是界面中唯一的彩色品牌元素，与中性基调冲突；单色标志与 ChatGPT、Vercel 等产品的品牌克制一致（FR-007）。标志为原创图形，不复刻任何产品的商标。

## R12 字体、字号与间距

- **Decision**：字体保持 Geist + 系统中文字体回退。字号层级用 Tailwind v4 的 `@theme` 定义语义 token（详见 [data-model.md](./data-model.md#排版)）：

  | 用途                   | 字号 / 字重         |
  | ---------------------- | ------------------- |
  | 页面标题               | 16 / 600            |
  | 正文（任务标题、导航） | 15 / 400            |
  | 次要信息               | 13 / 400，`--muted` |
  | 分组标题               | 12 / 500，`--muted` |

  所有输入框保持 16px（宪章 I）。间距沿用 Tailwind 4px 刻度，约定只使用 1、2、3、4、6、8 档。

- **Rationale**：现状下标题与正文都是 14–16px，层级靠字重区分，偏弱；次要信息 12px 在中文下偏小。

## R13 动效

- **Decision**：
  - 弹层与面板：`opacity` + `transform`，150–200ms，`ease-out`。
  - 任务勾选：圆圈填充 + 对勾描边，用 `stroke-dashoffset` 绘制，150ms。
  - Toast：淡入加下移，150ms。
  - 不做列表重排动画。React `<ViewTransition>` 在 Next 16 中仍需 experimental 开关，违背“简单优先”。
  - 现有 `prefers-reduced-motion` 全局规则保留（FR-014）。

## R14 测试与度量

- **SC-001 字符图标为 0**：
  - **静态检查**：新增 Vitest 用例 `src/components/glyph-audit.test.ts`，扫描 `src/**/*.tsx` 的源码。去掉注释后，断言不含表情（`\p{Extended_Pictographic}`）及以下字符范围：箭头 U+2190–21FF、技术符号 U+2300–23FF、几何图形 U+25A0–25FF、杂项符号 U+2600–26FF、装饰符号 U+2700–27BF、杂项符号与箭头 U+2B00–2BFF。白名单只放排版用的 `·`、`…` 与全角标点。
  - **运行时检查**：E2E 新增 `e2e/visual.spec.ts`，在每个页面遍历可见文本节点做同样的检查。
  - `due-fields` 预览里的 `→` 改为“截止：”前缀。E2E `due-reminders.spec.ts` 的 `toContainText("→")` 相应改为 `toContainText("截止：")`，断言的仍是“显示了换算预览”。
- **SC-005 对比度**：
  - **token 层**：新增 Vitest 用例 `src/app/tokens.test.ts`，解析 `globals.css` 中浅色/深色两组变量，按 WCAG 相对亮度公式断言关键配对：正文/次要文字对各表面 ≥ 4.5:1；`--border-strong`、图标色对各表面 ≥ 3:1；`--danger` 对背景 ≥ 4.5:1。零依赖。
  - **页面层**：新增开发依赖 `@axe-core/playwright`。`visual.spec.ts` 在浅色/深色（`page.emulateMedia({ colorScheme })`）下对 5 个页面执行 axe，断言没有 `serious`/`critical` 违规。
- **其他 E2E**（按故事拆分为 `controls.spec.ts`、`structure.spec.ts`、`states.spec.ts`，见 plan）：
  - Tooltip：桌面项目中悬停 Composer 按钮，出现“截止时间”；键盘聚焦同样出现。
  - 底部面板：移动项目中打开“设置优先级”，面板底边贴合视口底部。
  - 返回保留：滚动列表并设置筛选 → 进入详情 → 点“返回列表”，`scrollY` 与 URL 不变。
  - 空状态：空回收站显示“回收站是空的”。
- **SC-002/003/004**（主观与可用性）：在 [quickstart.md](./quickstart.md) 中给出 5 人走查脚本与记录表，不做自动化。
