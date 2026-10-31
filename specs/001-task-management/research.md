# Phase 0 研究：任务管理核心

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Next.js 相关结论均来自项目内置文档 `node_modules/next/dist/docs/01-app/`（Next.js 16.4），文件路径在各条目中注明。

---

## R1. 界面风格：类 ChatGPT / OpenAI

**Decision**：采用 ChatGPT 网页版的布局与视觉语言，映射到任务管理场景：

| ChatGPT 元素                               | TaskAgent 对应                                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 左侧会话侧栏（桌面常驻 260px，移动端抽屉） | 侧栏：全部任务 / 已延期 / 回收站；“项目”分组；“标签”分组；底部“管理标签与项目”                    |
| 侧栏顶部“新聊天”“搜索聊天”                 | “新建任务”（聚焦底部输入框）、“搜索任务”（聚焦搜索框）                                            |
| 会话条目右侧 “⋯” 菜单（重命名/删除/归档）  | 项目、标签条目的 “⋯” 菜单（重命名/归档/删除）                                                     |
| 居中的内容列（max-width ≈ 48rem）          | 任务列表与任务详情居中显示，`max-w-3xl`                                                           |
| 底部圆角输入框 + 圆形“发送”按钮 + 工具按钮 | 底部 Composer：多行标题输入、工具条（截止 / 重复 / 提醒 / 优先级 / 标签 / 项目），圆形“↑”提交按钮 |
| 顶部细栏（模型切换、分享）                 | 顶部栏：侧栏开关、当前视图标题、筛选 / 排序按钮                                                   |
| 中性灰阶配色，几乎无彩色，主按钮黑/白      | 同左；彩色只用于“危险/已延期”等语义状态，且始终配文字或图标                                       |
| 顶部居中 toast                             | 删除撤销、提醒、离线提示均使用顶部居中 toast                                                      |

设计变量（替换 `src/app/globals.css` 中现有变量，保持语义化命名，同时支持浅色/深色）：

| 变量                   | 浅色      | 深色      | 用途                       |
| ---------------------- | --------- | --------- | -------------------------- |
| `--background`         | `#ffffff` | `#212121` | 主内容区                   |
| `--foreground`         | `#0d0d0d` | `#ececec` | 正文                       |
| `--sidebar`            | `#f9f9f9` | `#171717` | 侧栏背景                   |
| `--surface`            | `#ffffff` | `#303030` | Composer、卡片、弹出层     |
| `--surface-hover`      | `#ececec` | `#2f2f2f` | 列表项/侧栏项 hover 与选中 |
| `--border`             | `#e5e5e5` | `#3a3a3a` | 分隔线、输入框描边         |
| `--muted`              | `#5d5d5d` | `#b4b4b4` | 次要文字（对比度 ≥ 4.5:1） |
| `--primary`            | `#0d0d0d` | `#ffffff` | 发送按钮、主按钮           |
| `--primary-foreground` | `#ffffff` | `#0d0d0d` | 主按钮文字                 |
| `--danger`             | `#d92d20` | `#f97066` | 删除、已延期               |

圆角：Composer `rounded-[28px]`，列表项与菜单 `rounded-xl`，按钮 `rounded-full`。阴影仅用于 Composer 与弹出层。字体沿用现有 Geist + 中文系统字体回退。

**Rationale**：用户明确要求 ChatGPT 风格；这种布局本身是移动优先的（单列 + 底部输入 + 抽屉侧栏），与宪章 I 一致；“底部输入框 + 工具条”天然适合“随手记任务”（SC-001 的 10 秒内创建）。

**Alternatives considered**：引入组件库（shadcn/ui、Radix）——宪章 V 要求优先平台能力，原生 `popover` 与 `<details>` 已能满足菜单、抽屉和弹层，故不引入。照搬 ChatGPT 的“对话流”展示任务——任务需要可扫描的列表与筛选，对话流不适合，只借鉴外壳和输入框。

---

## R2. 不依赖 JS 的抽屉、菜单与弹出层

**Decision**：

- 移动端侧栏抽屉、“⋯”菜单、筛选面板、Composer 工具条的弹出层，统一使用 HTML **`popover` 属性** + `popovertarget` 按钮。它在 JS 加载前就能用，并自带 Esc 关闭、点外部关闭（light dismiss）和焦点管理。
- Composer 中“更多选项”的展开、主列表底部“已完成（N）”折叠分组使用 `<details>/<summary>`（FR-036）。
- 需要用户确认的操作（完成仍有未完成子任务的父任务、删除有任务的标签或项目、删除重复任务时选择范围）**不用** `confirm()` 或 JS 对话框。Server Action 先返回 `{ needsConfirm }` 状态，界面再渲染一个确认表单。`useActionState` 在无 JS 时也会把这个状态渲染回页面，因此确认流程同样可以渐进增强。

- **实现约束（实测，Next 16.4.3）**：`useActionState` 不能与 `.bind` 绑定参数的 Server Action 一起使用——页面水合前以原生表单提交时，服务端渲染会陷入死循环（CPU 持续 100%+、内存不断增长）。需要 `useActionState` 的 action（`completeTask`、`deleteTask`、`purgeTask` 等）一律以 `(prevState, formData)` 为签名，任务 id 通过隐藏字段 `id` 传入并用 Zod 校验；只作普通表单 action 的（`uncompleteTask`、`restoreTask`）可以继续用 `.bind`。

**Rationale**：满足宪章 IV（核心操作无 JS 可用）和宪章 V（不引入 UI 库）。目标浏览器（iOS Safari 17+、Chromium 114+）都支持 `popover`。

**Alternatives considered**：`<dialog>` 需要 JS 才能打开（`command` / `commandfor` 调用器在 iOS 上支持不足），因此只把它作为增强手段，不做主要实现。

---

## R3. 时区、日期计算与截止时间存储

**Decision**：

- 截止时间存为 UTC 绝对时刻 `due_at`，另加 `due_has_time` 标记“只设了日期”。只设日期时，`due_at` = 当地 23:59:59.999。“已延期”的判定统一为 `due_at < now`。
- 用户时区：客户端组件 `<TimezoneSync>` 在首次加载时把 `Intl.DateTimeFormat().resolvedOptions().timeZone` 写入 `tz` cookie（有效期 1 年）。如果它和现值不同，就调用 `router.refresh()`。服务端渲染和 Server Action 通过 `cookies()` 读取它；没有 cookie 时（首次访问或无 JS）回退到环境变量 `APP_TIMEZONE`（默认 `Asia/Shanghai`，在 `src/lib/env.ts` 中校验）。
- 日期时间都由服务端按这个时区格式化（`Intl.DateTimeFormat`），避免水合不一致。
- 时区相关运算（加天数、下周 X、下个月几号、当地 23:59）使用 **`date-fns` v4 + `@date-fns/tz`**（`TZDate`）。

**Rationale**：FR-019 和 FR-025 都需要“在用户时区”做日历运算（例如“明天下午3点”“下一个周一的完成时钟点”）。只用 `Date` 加手写偏移，在夏令时、跨月等情况下很容易出错。Temporal 在 Node 22 和 iOS Safari 上都还不能直接使用。date-fns 按需导入、支持 tree-shaking，客户端只会打包实际用到的函数。

**Alternatives considered**：只用 `Intl` 手写时区运算——容易出错，测试成本高；`dayjs` + 插件——时区插件在 DST 边界有已知问题；Temporal polyfill——体积大（约 50KB 以上）。

> 新增运行时依赖，已在 plan.md 的 Complexity Tracking 中说明（宪章 V）。

---

## R4. 相对时间解析（FR-019）

**Decision**：自写纯函数 `parseDueText(text, now, timeZone)`，放在 `src/features/tasks/due-parser.ts`（不引入 `server-only`，前后端共用）。返回 `{ ok: true, dueAt, hasTime } | { ok: false, examples }`。支持的语法（中文、可组合）：

- 日期部分：`今天`、`明天`、`后天`、`大后天`、`N天后`、`N周后`、`下周X`、`周X/星期X`（本周还没过就取本周，否则取下周）、`M月D日/号`、`M/D`（今年已过的日期取明年）、`YYYY年M月D日`（按原样取用；详情页把只有日期的截止时间预填成这种写法，未水合时原样提交可解析回同一日期）；`N` 可以是阿拉伯数字或中文数字一至三十一。
- 时间部分：`N小时后`、`N分钟后`、`[上午|早上|中午|下午|晚上]H点[半|M分]`、`H:MM`；`下午/晚上` 的 1–11 点加 12 小时。
- 只有日期没有时间 → `hasTime = false`；只有时间没有日期 → 今天（如果该时刻已过，则取明天）。
- 解析不出来 → `{ ok: false }`，界面提示可用的写法示例（US3 场景 7）。

客户端在输入时实时显示换算结果（“→ 11月2日 周日 15:00”），满足“保存前显示”；若换算结果早于当前时间，预览同时提示“截止时间早于当前时间”（Edge Case“保存前给出提示”）。服务端在 Server Action 里用同一个函数重新解析，以服务端结果为准。无 JS 时没有实时预览：服务端解析成功后直接保存，并在任务行上显示具体时间；解析失败则返回错误，并保留用户输入。这一行为已在澄清（2026-10-31）中确认，并写入 FR-019。

**Rationale**：FR-019 的语法范围很窄，几百行以内的解析器就能 100% 覆盖（SC-006），用 Vitest 做表驱动测试，覆盖每种写法和边界。

**Alternatives considered**：`chrono-node` 的中文解析——体积大，中文覆盖不全，也无法保证 SC-006 的 100% 正确率；把自然语言从标题里自动抽取出来（如“明天下午3点 交周报”）——容易误伤标题文本（如“3天后去医院复查”本身就是标题），本期不做，只在专门的“截止时间”输入框里解析。

---

## R5. 数据刷新与 Server Action 模式

**Decision**：

- 任务数据不缓存（不用 `'use cache'`）。所有读取都在 `<Suspense>` 内（`01-getting-started/08-caching.md`）。
- 写操作完成后调用 `revalidatePath("/", "layout")`，刷新整个应用，因为侧栏计数、列表、详情都依赖同一份数据。在 Server Function 中，它会在同一次响应里返回更新后的 UI（`03-api-reference/04-functions/revalidatePath.md`、`02-guides/server-actions.md`）。
- 需要“当前时间”的读取（判断已延期、到期提醒）放在 DAL 函数里，先 `await connection()` 再取 `Date.now()`（`connection.md`），避免预渲染时把时间固定下来。
- 读取 `searchParams`、`cookies()` 的组件都放在 `<Suspense>` 内（`searchParams` 是 Promise）。
- 不使用 `export const dynamic/runtime` 等段配置（cacheComponents 下会报错）。
- 表单统一采用：`useActionState(serverAction, initialState)` + `<form action>`，Server Action 签名为 `(prevState, formData)`；只需要 id 的操作用 `action.bind(null, id)`（`02-guides/forms.md`）。失败时返回 `{ values, fieldErrors }` 回填（宪章 IV）。
- 防重复提交：提交按钮 `disabled={pending}`。“创建任务”的表单附带客户端生成的 `requestId`（UUID，作为新任务的 id，无 JS 时由服务端渲染表单时生成）。主键冲突视为同一请求已经成功，直接返回成功（FR-033 不重复创建）。

**Rationale**：tag 只对缓存数据有效（`09-revalidating.md`），本应用的读取不缓存，所以用路径刷新最简单可靠。

**Alternatives considered**：`refresh()` 只刷新当前路由，已访问的其他路由（Cache Components 用 `<Activity>` 最多保留 3 个）可能显示旧数据；`'use cache'` + `cacheTag/updateTag` 可以减少数据库读取，但单用户、数据量在 1000 条级别，没有必要（宪章 V）。

---

## R6. 重复任务的语义细化

**Decision**：

1. 下一次截止时间按“完成时刻 + 规则”计算（澄清 Q3）。日期取完成时刻之后、第一个符合规则的日子，时钟点取完成时的时钟点；纯函数 `nextOccurrence` 见 [data-model.md](./data-model.md#recurrence_rules重复规则)。
2. FR-027 的“仅本次 / 本次及以后”只在**修改当前实例的截止时间**时询问：选“本次及以后”时按新截止日期更新规则（每周替换星期位、每月改日号、每天不变）。直接修改规则本身不询问，总是从当前实例起生效（澄清 2026-10-31）。标题、备注、标签等内容总是修改当前实例，下一次实例从当前实例复制，所以修改会自然延续。具体规则见 data-model「编辑范围」。
3. “仅删除本次”= 删除本实例，并以删除时刻为起点生成下一次实例（澄清遗留项，按 Q3 同一规则）。
4. 撤销完成时，回收由本实例生成、还没有被完成的下一次实例；如果下一次实例已经完成，本实例就转为普通任务。
5. FR-028 用部分唯一索引兜底，见 data-model。

**Rationale**：任一时刻只有一个未完成实例，“本次及以后”的内容修改天然就会延续。要支持“仅本次修改标题、以后仍用旧标题”，就得给每个规则单独存一份完整的任务模板（包括子任务、标签），复杂度翻倍，而用户价值很低。

**Alternatives considered**：给规则存独立模板——见上，拒绝；预先生成未来 N 个实例——和“从完成时刻计算”矛盾，也违反 FR-028。

> 第 2 点已在澄清（2026-10-31）中确认，并写入 FR-027 与 US4 场景 4。

---

## R7. 应用内提醒（FR-021/022/023）

**Decision**：

- 每个任务最多一个提醒，存为 `remind_offset_min` + 冗余的 `remind_at`。
- 根布局里放一个 `<Suspense>` 包裹的服务端组件 `ReminderFeed`，用来读取：(a) 已到期但还没显示的提醒 `remind_at <= now AND reminder_seen_at IS NULL`；(b) 未来 24 小时内的提醒。它把这两类数据传给客户端组件 `<ReminderCenter>`。
- `<ReminderCenter>` 收到后：(a) 立即显示为 toast；(b) 用 `setTimeout` 定时，到点显示。页面重新可见（`visibilitychange`）时调用 `router.refresh()` 重新拉取。显示后调用 Server Action `markRemindersSeen(ids)`，此后同一提醒不会再显示（edge case“不重复显示”）。
- 完成、删除任务或清除截止时间时，把 `remind_at` 设为 NULL（FR-023）。补发时会再查一次任务状态，已完成或已删除的任务不提醒。
- 不使用 Notification API 或 Push（澄清 Q2）。

**Rationale**：只要应用开着，`setTimeout` 就能精确到秒级，不需要轮询（SC-005 要求 1 分钟内）。打开应用时由服务端查询已到期的提醒，就能补发（SC-005 第二部分）。

**Alternatives considered**：每 30 秒轮询——浪费资源，而且时间精度不如 setTimeout；Service Worker 定时——浏览器不支持可靠的后台定时。

---

## R8. 回收站与 30 天清理（FR-005/006/007）

**Decision**：软删除（`deleted_at`）。所有查询都把 `deleted_at < now - 30d` 当作不存在。物理清理放在写操作的 Server Action 末尾，用 `after(() => purgeExpiredTrash())` 执行（`03-api-reference/04-functions/after.md`），不阻塞响应。删除后的“撤销”：有 JS 时在顶部 toast 里调用 `restoreTask`；无 JS 时 Server Action 重定向到 `/?undo=<id>`，页面渲染一个带“撤销”表单的横幅。

**Rationale**：Next.js 没有内置定时任务（文档未提供），应用只在本地或私有网络运行（澄清 Q1），没有外部 cron 可用；查询层过滤保证正确性，清理时机只影响存储。

**Alternatives considered**：外部 cron 或 Route Handler 定时调用——需要部署基础设施，与“本期仅本地或私有网络使用”的前提不符。

---

## R9. 预置标签与数据迁移

**Decision**：

- `pnpm db:generate` 生成表结构迁移。
- 另外用 `drizzle-kit generate --custom --name=seed_preset_tags_and_backfill` 生成一个自定义迁移，用来：(a) 插入预置标签“工作 / 生活 / 学习”（`INSERT OR IGNORE`）；(b) 回填旧数据，`completed = 1` 的任务设置 `completed_at = updated_at`，然后删除 `completed` 列。如果 drizzle-kit 生成的 SQLite 重建表迁移已经做了列迁移，以生成结果为准，在自定义迁移里只补回填。
- 已提交的 `0000` 迁移不修改。

**Rationale**：预置标签只插入一次，用户删掉后不会在运行时被重新插入（假设：预置标签可删除）。符合宪章“schema 变更必须通过 `pnpm db:generate` 生成迁移”。

**Alternatives considered**：在应用启动时执行“如果不存在就插入”——会把用户删掉的预置标签又加回来。

---

## R10. 断网提示（FR-035）

**Decision**：

- 不开启 Next.js 实验特性 `experimental.useOffline`。它会让被中断的 Server Action 保持等待、恢复联网后自动重试（`02-guides/offline-support.md`），这和澄清 Q2 的结论“断网时明确提示未保存、不自动重试”相冲突。
- 客户端组件 `<OfflineBanner>` 监听 `online` / `offline` 事件，断网时在顶部显示常驻提示“网络不可用，修改不会被保存”。
- 所有表单的 `onSubmit` 增强：如果 `navigator.onLine === false`，就 `preventDefault()`，显示“网络不可用，未保存”，表单内容保持不变。
- 请求途中断网会导致 Action 抛出网络错误：由路由级 `error.tsx` 显示“保存失败，请检查网络后重试”。
- **草稿暂存**（澄清 2026-10-31，FR-035）：Composer 与任务详情表单使用客户端 hook `useFormDraft(formKey)`：提交时把表单字段写入 `sessionStorage`（键为 `draft:<formKey>`）；action 返回 `ok` 后删除；表单挂载时若存在草稿，则按字段逐个填回：只有当字段的当前值仍等于服务端渲染时的初始值（`defaultValue`；Composer 为空串，详情表单为任务的已保存值）时才用草稿覆盖，这样既能在详情表单中恢复修改，又不会覆盖水合前用户已输入的内容；有字段被恢复时显示 `role="status"` 提示“已恢复未保存的修改”。草稿包含隐藏字段（如 Composer 的 `requestId`），填回时一并恢复，这样请求实际已到达服务器、只是响应丢失时，再次提交会被识别为重复提交，不会重复创建（FR-033）。`error.tsx` 的“重试”按钮调用 `reset()` 重新渲染路由，表单随之挂载并恢复草稿。不自动重新提交。草稿只是未提交成功的表单输入，不是任务数据，与“不在本地暂存任务数据”不冲突。
- 无 JS 时请求途中断网由浏览器显示网络错误页，返回上一页时浏览器通常会保留表单内容；这是浏览器行为，不额外处理。

**Rationale**：用平台事件就能满足“明确提示、保留输入”，不需要引入实验特性或 Service Worker。

**Alternatives considered**：启用 `useOffline` —— 行为与规格不一致，而且是实验特性；把每个 Server Action 包在客户端函数里捕获网络错误 —— 会破坏无 JS 时的渐进增强（`useActionState` 必须直接接收 Server Action）。

---

## R11. 澄清遗留项的处理

- **已归档项目里的任务**：不出现在“全部任务”和筛选结果中，只能在该项目的视图里看到；侧栏把已归档的项目收进折叠的“已归档”分组。
- **“仅删除本次”之后的下一次实例**：见 R6 第 3 点。

---

## R12. 搜索（FR-037）

**Decision**：用 SQL `LIKE '%kw%' ESCAPE '\'` 匹配 `tasks.title`、`tasks.notes`，以及 `EXISTS (SELECT 1 FROM subtasks WHERE title LIKE …)`；先转义关键词中的 `%`、`_`、`\`。SQLite 的 `LIKE` 默认对 ASCII 不区分大小写，正好满足“英文不区分大小写”。关键词放在 `?q=` 里，和其他筛选参数一起做 AND 组合。输入框带 300ms 防抖，用 `router.replace` 更新 URL；无 JS 时用 GET 表单提交。

**Rationale**：1000 条数据量下，全表 LIKE 在毫秒级完成（SC-003 要求 1 秒内）。

**Alternatives considered**：SQLite FTS5 —— 中文需要额外的分词器，这个数据量下也没有必要。

---

## R13. 测试策略

**Decision**：

- **Vitest 单元测试**（`src/**/*.test.ts`）：`due-parser`（表驱动，覆盖 FR-019 的所有写法和无法识别的输入）、`recurrence`（每天、每周多选、每月 31 号、跨年、夏令时时区）、`status`（显示状态派生、进度百分比）、各 `validation.ts` 中的 schema、搜索关键词转义。
- **Vitest 集成测试**（`*.integration.test.ts`）：使用临时 libSQL 文件数据库并执行全部迁移。对 `next/cache`、`next/headers` 用 `vi.mock`，对 `server-only` 在 vitest 配置里设置空别名。覆盖事务密集的操作：完成或撤销重复任务、恢复重复任务、删除标签或项目时解除关联、回收站过期过滤、部分唯一索引。
- **E2E 运行约束（实测）**：开发服务器按需编译，多个 worker 同时首次访问未编译的路由会触发整页重新加载，因此 `e2e/global-setup.ts` 先逐个打开各路由预热；E2E 时通过 `E2E=1` 隐藏开发指示器（手机视口下它会挡住底部输入框的按钮）；提醒是全局的，依赖“提醒未被其他页面显示过”的用例放在单独的 Playwright 项目 `isolated` 中，在其他项目完成后运行。
- **Playwright E2E**（`e2e/*.spec.ts`）：每个用户故事至少一个主流程，跑桌面、Android、iOS 三个视口（宪章 III），另加“页面脚本未加载”的创建、完成和删除测试：用 `page.route` 拦截应用的脚本包，使页面始终不水合。不使用 `javaScriptEnabled: false`，因为开启 Cache Components 后 `<Suspense>` 内的动态内容要靠 React 的内联脚本插入页面，完全禁用 JS 时只能看到占位；而宪章 IV 针对的是“脚本尚未加载完”的水合延迟，此时内联脚本照常执行。提醒相关测试使用 `page.clock` 控制时间。
- 修改现有的 `e2e/tasks.spec.ts`，适配新界面（宪章 III 不允许删除测试：沿用原有用例的语义，只更新选择器）。

**Rationale**：宪章 III 要求纯逻辑必须有单元测试、每个用户故事必须有 E2E，事务正确性则用集成测试兜底。
