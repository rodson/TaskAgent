# Phase 0 研究：按天与按周的任务计划与回顾

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Next.js 相关结论均来自项目内置文档 `node_modules/next/dist/docs/01-app/`（Next.js 16.4），文件路径在各条目中注明。业务规则一律以 [spec.md](./spec.md) 的 FR 编号为准，本文档只解决技术实现选择。

---

## R1. 计划归属的存储形态

**Decision**：`tasks` 表新增两列，均为**本地日历日字符串** `TEXT`，格式 `YYYY-MM-DD`：

| 列          | 含义                       | 取值                                |
| ----------- | -------------------------- | ----------------------------------- |
| `plan_day`  | 用户安排在哪一天做         | `YYYY-MM-DD` 或 `NULL`              |
| `plan_week` | 该任务所属周的**周一日期** | `YYYY-MM-DD`（必须是周一）或 `NULL` |

四种合法组合（FR-002）：

| `plan_day` | `plan_week`      | 语义                 | 出现的视图                   |
| ---------- | ---------------- | -------------------- | ---------------------------- |
| `NULL`     | `NULL`           | 无计划归属           | 仅「全部任务」等既有视图     |
| 某日       | 该日所在周的周一 | 归属某一天           | 该日的日计划、所在周周计划   |
| `NULL`     | 某周一           | 归属该周但「待安排」 | 仅该周周计划的「待安排」分组 |
| 某日       | `NULL`           | **非法**             | Zod 拒绝，SQL `CHECK` 兜底   |

不变式：`plan_day` 非空时，`plan_week = toWeekStart(plan_day)`，由服务端在写操作时推导；一周固定周一至周日，跨年周按周一所在年份归属（FR-001、Edge Case）。索引 `tasks_plan_idx (plan_week, plan_day)`：日计划查 `plan_week = ? AND plan_day = ?`，周计划与周计划完成比例分母查 `plan_week = ?`，都能命中前缀。

**Rationale**：spec 明确「计划日期是日历日，不随设备时区改变」（Assumptions、FR-001）。若存 UTC 时间戳，用户把手机从 `Asia/Shanghai` 换到 `America/New_York`，同一个任务会跳到前一天；字符串日历日没有这个问题。同时 FR-003 要求计划归属与截止时间独立，因此不能复用 `due_at`（改计划日期不得触发 `remind_at` 重算、`reminder_seen_at` 清空、重复规则 `scope` 确认）。存周一日期而不是「第 N 周」编号，是为了让跨年周与任意历史周都能直接用字符串比较，无需 ISO 周编号换算。

**Alternatives considered**：① 复用 `due_at` 的日期部分——违反 FR-003，且只设日期的任务 `due_at` 是当地 23:59:59.999，西半球会落到次日；② 新增一张 `task_plans` 关系表——为 1:1 属性引入 join，违反宪章 V「不为将来抽象」；③ 只存 `plan_day`，周边界查询时现算——见 [plan.md Complexity Tracking](./plan.md#complexity-tracking)，会产生 OR 条件且无法复用 `TZDate`；④ 存 ISO 周编号字符串——跨年周需要额外年份字段和换算逻辑。

---

## R2. 存量数据的回填

**Decision**：分两步，均在迁移期完成，**不在应用运行时写数据**：

1. `0004_*.sql` 由 `pnpm db:generate` 生成：加 `plan_day`、`plan_week` 两列与 `tasks_plan_idx` 索引；列可空，已有行自动为 `NULL`。
2. `0005_*.sql` 由 `pnpm db:generate` 二次生成，用 SQLite 表重建加入 CHECK 约束（必须先有 `plan_day`/`plan_week` 两列，否则 drizzle-kit 生成的 `INSERT … SELECT` 会引用旧表不存在的列）；`0006_backfill_plan_dates.sql` 参照 `0002_seed_preset_tags_and_backfill.sql` 先例手写，并登记 `drizzle/meta/_journal.json`：对 `due_at IS NOT NULL AND plan_day IS NULL AND plan_week IS NULL` 的存量行，把 `due_at` 按 `APP_TIMEZONE` 换算成当地日期写入 `plan_day`，再推出周一写入 `plan_week`；无截止时间的任务保持 `NULL/NULL`（FR-005）。

**已知限制（写入 quickstart 抽查项）**：迁移进程没有请求上下文，拿不到浏览器写入的 `tz` cookie，只能使用 `src/lib/env.ts` 已校验的 `APP_TIMEZONE`（默认 `Asia/Shanghai`，UTC+8、无夏令时）。若实际使用时浏览器时区与 `APP_TIMEZONE` 不同，个别存量任务的计划日期可能偏移一天；用户可用 FR-009 在日／周视图中调整。新任务不存在此问题——FR-004 的派生发生在有 `tz` cookie 的 `createTask` 里。若部署把 `APP_TIMEZONE` 改成带夏令时的时区，`0006` 的换算需同步按该时区重新生成，这是本期明确接受的范围边界。

**Rationale**：宪章「技术约束」规定「写操作统一使用 Server Actions」，迁移不属于应用写操作，但**在 DAL / 页面读取时惰性回填属于隐藏写**，会违反该条；而且惰性回填还需要额外哨兵值区分「尚未回填」与「用户显式清除了计划」，复杂度更高。0002 已确立「手写回填 SQL + 手工登记 journal」的先例，改动面最小。

**Alternatives considered**：① 读时按 `tz` cookie 从 `due_at` 派生计划日期——改 `due_at` 会连带改变计划归属，直接违反 FR-003，且无法持久化用户显式清除的选择；② 首次打开 `/plan` 时由 Server Component 惰性回填——隐藏写、需哨兵列、首屏变慢，且并发下要做幂等控制；③ 把 `db:migrate` 换成 TS 脚本用 `@date-fns/tz` 精确换算——仍拿不到浏览器时区，只是把偏移算得更准，却要改所有环境的迁移入口（含 `e2e/reset-db.mjs`）；④ 完全不回填——违反 FR-005，存量带截止时间的任务在日视图里集体消失。

---

## R3. 路由与 URL 参数形态

**Decision**：**单一路由 `src/app/plan/page.tsx`**，用三个 URL 参数表达四个视图：

| 参数    | 取值               | 缺省                       | 语义                                       |
| ------- | ------------------ | -------------------------- | ------------------------------------------ |
| `scope` | `day` \| `week`    | `day`                      | 日视图 / 周视图                            |
| `mode`  | `plan` \| `review` | `plan`                     | 计划 / 回顾                                |
| `date`  | `YYYY-MM-DD`       | 用户时区的今天（请求时算） | 日视图=所选日；周视图=该日所在的周一至周日 |

- 四个视图：`day+plan`（US1）、`week+plan`（US2）、`day+review`（US3）、`week+review`（US4）。FR-028 的「切换视图后所选日期／周保持一致」只需保持 `date` 不变、替换 `scope`/`mode`。
- 参数由 `planQuerySchema`（`src/features/planning/validation.ts`）解析：非法值静默忽略、未知参数丢弃，与 `listQuerySchema` 的容错风格一致；**不复用 `listQuerySchema`**，也不把 `listHref()` 的筛选参数带进 `/plan`，实现 FR-024 的双向隔离。
- 链接由纯函数 `planHref()` / `shiftPlanDate()` / `todayHref()`（`plan-url.ts`）生成，配套单测。日期导航、视图切换、日期跳转全部是 `<Link>` 或 `<form method="get">`，无 JS 可用。
- 页面为同步壳，标题依赖参数所以放在 `<Suspense>` 内的 async 组件里，骨架给出静态占位标题（照 `src/app/page.tsx` 的 `HomeSkeleton` 写法）；导出静态 `metadata: { title: "计划与回顾" }`。

**Rationale**：四个视图共享同一个日期锚点、同一套外壳与同一份数据读取路径，单路由只需一个 Suspense 边界、一套骨架、一条 E2E 预热路径；「今天」「本周」两个侧栏入口也只是同一 URL 的不同参数。Next.js 16 中 `searchParams` 是 Promise 且属 Request-time API（`01-app/03-api-reference/03-file-conventions/page.md` L69/L117-121），把它下推到 Suspense 内 await 能保留最大静态外壳（`01-app/01-getting-started/08-caching.md` L476-501）。

**Alternatives considered**：① 四条独立路由（`/day`、`/week`、`/day/review`、`/week/review`）——四个同步壳与四套骨架重复，切换视图要跨路由重建状态；② 在 `/` 上加 `view=day|week` 参数——与 `listQuerySchema` 的筛选/搜索参数纠缠，FR-024 要求互不继承、互不清空，实现与测试都更脆；③ 把视图状态放客户端 state / cookie——URL 不可分享、无 JS 不可用，违反宪章 IV。

---

## R4. 本地自然日周边界与回顾统计

**Decision**：回顾只认 `completed_at`（现有 UTC 毫秒列），过滤 `completed_at IS NOT NULL AND deleted_at IS NULL`（FR-015/020）。边界换算在服务端用 `TZDate` 完成，**先算 UTC 毫秒，再交给 SQL 做一次范围比较**：

- `localDayRange(day, tz)`：`new TZDate(\`${day}T00:00:00.000\`, tz).getTime()`为起点，次日 00:00 当地时间为终点（半开区间`[start, end)`）。夏令时导致某一天只有 23 或 25 小时时，`TZDate` 会自动处理，无需硬编码 86400000。
- 日回顾：`completed_at >= start AND completed_at < end`，`ORDER BY completed_at ASC`（FR-016 的「从早到晚」）；`共完成 N 条 = rows.length`。
- 周回顾：`weekBounds(monday, tz)` 取该周一 00:00 到下周一 00:00 的 UTC 区间，**一条范围查询**取出全周记录，再在 JS 里用 `formatLocalDay(completedAt, tz)` 分组为 7 个日历日（含 0 的日期），得到每日分布与按日分组清单（FR-016）。
- 「本周计划任务的完成情况」（FR-017）：分母 = `plan_week = monday AND deleted_at IS NULL` 的任务数；分子 = 其中 `completed_at IS NOT NULL` 的任务数；百分比 `Math.round(done/total*100)`，`total = 0` 时不显示百分比。与「本周完成总数」分别标注口径。
- 日历运算（求周一、加一天、跨年周）统一用 `TZDate` 固定 `UTC` 时区构造 **纯日历日**，不掺入用户时区；只有 `localDayRange` / `formatLocalDay` 使用用户时区。避免把 `YYYY-MM-DD` 经本地 `Date` 解析时发生偏移。
- 子任务不计入；父任务完成计 1 条；重复任务的每个已完成实例按各自 `completed_at` 计入（FR-018）。撤销完成清空 `completed_at`（既有 `uncompleteTask` 行为）后自动从所有回顾中消失，再完成时按新时刻计入（FR-019）。

**Rationale**：SQLite 没有 IANA 时区库，把周边界/DST 下推到 SQL 必然出错；先换算成绝对毫秒区间既准确又能命中既有 `tasks_active_idx (deleted_at, completed_at, due_at)`。全周只查一次、JS 分组，避免 7 次查询（SC-003 的 1000 条 / 90 天 <1 秒）。`formatDue` 等既有函数已在服务端按 `tz` 格式化，回顾沿用同一 `resolveTimeZone()` 来源，避免首访前后不一致。

**Alternatives considered**：① SQL `date(completed_at/1000,'unixepoch')` 按 UTC 日期分组——与用户本地「今天做了什么」不符；② 每条任务单独调用 `Intl.DateTimeFormat` 再在客户端分组——把全表拉到浏览器，违反宪章 II 的裁剪要求且 1000 条下更慢；③ 新增 `completed_local_day` 冗余列——需在每次完成/撤销/时区变化时维护，且用户换时区后历史归集会变，与 spec「按查看时当前时区换算」冲突（Edge Case）。

---

## R5. 移动端周视图布局

**Decision**：

- < 640px：周一到周日**纵向堆叠 7 个分组**，每组标题为「11月4日 周三 · 2 条」，下面是该日任务清单；顶部另有一条紧凑的 7 格分布条（`grid-cols-7`，每格只显示星期缩写 + 数量，点击锚点到对应分组）。无横向滚动，7 个空白日期也显示空状态（FR-010）。「待安排」分组置于 7 天之后。
- 实施决策：所有宽度均纵向堆叠 7 个分组（7 列网格下每列不足以容纳任务行的「调整计划归属」表单，且会牺牲无横向滚动）；顶部紧凑分布条承担「一眼看全周」的作用，见 [ui-plan.md](./contracts/ui-plan.md)。
- 所有日期导航按钮 `size-11`，视图切换为文字 + 图标的标签式链接并用 `aria-current` 标出当前项；日期跳转用原生 `<input type="date">` + `method="get"` 表单，提交按钮文字「跳转」。状态不只靠颜色（FR-007、FR-025）。

**Rationale**：宪章 I 要求 360px 起无横向滚动，桌面式 7 列日历在 360px 下每列不足 50px，必然溢出或截断。纵向堆叠把「一周」表达成可滚动的清单，同时用分布条保留「一眼看出哪天任务多、哪天空着」的周视角（US2）。

**Alternatives considered**：① 横向可滚动的 7 列——直接违反「不得出现横向滚动」；② 移动端改成「只显示今天 + 左右滑切换日期」——丢失周视图的全局视角，US2 无法独立验收；③ 引入第三方日历组件——新运行时依赖，且自带横向滚动与 hover 交互，违反宪章 I、V。

---

## R6. 缓存/Suspense 与写操作刷新

**Decision**：沿用 001 [research.md R5](../001-task-management/research.md) 的既定策略，不引入任何新缓存机制：

1. 任务数据**不缓存**（不用 `"use cache"`），所有未缓存读取放在 `<Suspense>` 内并提供同高骨架。依据 `01-app/01-getting-started/08-caching.md` L105-107（`For components … that require fresh data on every request, do not use "use cache". Instead, wrap the component in <Suspense> and provide a fallback UI.`）与 L138（未包 Suspense 会触发 blocking-route insight）。
2. `searchParams`（Promise）、`cookies()`（`tz`）、`Date.now()`（算「今天/本周」）都在 `<Suspense>` 内；取当前时间前 `await connection()`（`01-app/03-api-reference/04-functions/connection.md` L36 点名同步数据库驱动需先 `connection()`）。`01-app/01-getting-started/08-caching.md` L167/L191：运行时 API 未包 Suspense 会触发 blocking-route insight。
3. 不使用 `export const dynamic/runtime` 段配置——`cacheComponents.md` L31 明确 `Cache Components requires the Node.js runtime and does not support the runtime route segment config`。
4. 写成功后沿用既有 `done()`：`revalidatePath("/", "layout")` + `after(purgeExpiredTrash)`。这是**根 layout 级失效**，覆盖新增 `/plan` 路由；新增的 `setTaskPlan` 也必须调用它，才能实现 FR-021「清单与统计立即更新」。`server-actions.md` L34-48 说明该刷新与 action 响应在同一个 Flight 流中返回。
5. 不引入 `revalidateTag`/`updateTag`：`version-16.md` L424-426 已把单参数 `revalidateTag` 标为弃用，且 `"use cache"` 内不能读 `cookies()`/`searchParams()`（`01-app/03-api-reference/01-directives/use-cache.md` L235-241），对单用户 1000 条量级无收益（宪章 V）。
6. 表单统一 `useActionState(serverAction, initialState)` + `<form action>`；**不得**把 `useActionState` 与 `.bind` 混用（001 research R2 的实测 bug），id 走隐藏字段 + Zod。校验失败按 `FormState` 回填 `values` / `fieldErrors`；`requestId` 防重复提交；`useFormDraft` + `useOfflineGuard` 覆盖断网与提交途中断网（FR-026）。

**Rationale**：`cacheComponents` 下把动态读取尽量下推到组件树深处才能最大化静态外壳（`08-caching.md` L476-501、`02-guides/streaming.md` L380「Prefer explicit <Suspense> boundaries close to the dynamic access」）；根 layout 失效是本项目唯一已被验证的刷新机制，新增路由无需第二套。

**Alternatives considered**：① 给四个视图各加 `cacheTag` + `updateTag`——需要请求参数作为缓存键，而 `"use cache"` 不允许读 `searchParams`/`cookies`，且要为 4 个视图 × 任意日期维护失效键；② 用 `export const instant = false` 关掉预渲染（`02-guides/ai-agents.md` L142-162 的「block」逃生口）——与宪章 IV「必须 Suspense 并提供加载占位」冲突；③ 客户端轮询或 `router.refresh()`——多一次往返，且无 JS 时无法工作。

---

## R7. 重复实例与既有写路径的兼容

**Decision**：

- `spawnNextInstance`（`src/features/tasks/recurring.ts`）复制白名单中**显式把 `plan_day` / `plan_week` 置为 `NULL`**，不继承原实例。理由：计划归属是「用户主动安排到某一天」的意图；下一次实例的日期由完成时刻 + 重复规则决定，自动按 `due_at` 重算会与 FR-003（两者独立）冲突，原样复制则会把「今天做」错误地带到下一次。用户可在周视图「待安排」或日视图重新安排。
- `completeTask` / `uncompleteTask` / `deleteTask` / `restoreTask` **不改计划列**：回顾统计完全由 `completed_at` + `deleted_at` 派生，因此 FR-019/020/021 自动成立；`restoreTask` 保留计划列，恢复后任务回到原日／周计划视图。
- `createTask` 扩展可选计划字段；未提供计划字段但有截止时间时，按 FR-004 从 `due_at` 的当地日期派生 `plan_day` + `plan_week`；显式传 `planScope=none` 时保持 `NULL/NULL`。`updateTask` 同步支持计划字段，且与 `resolveSchedule()` 的 `due_at` / `remind_at` / 重复规则 `scope` 逻辑完全解耦（FR-003）。
- `tasks_one_open_instance_uq` 部分唯一索引、`generatedFromTaskId` 回收、回收站 30 天清理（`after()`）、`markRemindersSeen` 不刷新页面等既有语义全部保持不变（FR-023）。

**Rationale**：001 的完成/撤销/重复事务已经很紧，新增列只要不进入这些路径就不会破坏 `tasks_one_open_instance_uq` 与实例回收；把计划变更收敛到「创建 + `setTaskPlan` + 详情编辑」三处，回归面最小。

**Alternatives considered**：① 让新实例继承原 `plan_day`——重复任务每天都会错误地留在同一天；② 按新 `due_at` 重算计划日期——把截止时间语义重新绑回计划归属，违反 FR-003；③ 为重复任务单独建「计划规则」表——宪章 V 明确不为将来创建抽象，且本期 spec 不支持周模板。

---

## R8. 图标与守护测试

**Decision**：`src/components/ui/icon.tsx` 的 `PATHS` **只新增两个名字**：

| 新图标           | 用途                                           |
| ---------------- | ---------------------------------------------- |
| `chevron-left`   | 上一天 / 上一周（与既有 `chevron-right` 成对） |
| `calendar-range` | 侧栏「本周」入口                               |

其余全部复用现有名称：今天=`calendar`、日期跳转=`calendar`、计划=`list-todo`、回顾=`check`、回到今天/本周=`rotate-ccw`、下一天/下一周=`chevron-right`。**不使用任何字符箭头或符号图标**（`glyph-audit.test.ts` 守护）。

新增图标后同步：`e2e/visual.spec.ts` 的 `pagesToVisit` 加入 `/plan?scope=day&mode=plan` 与 `/plan?scope=week&mode=review`，让渲染后文本节点的字符图标扫描覆盖新视图；`e2e/layout.spec.ts` 的无横向滚动路径加入 `/plan`。**不新增颜色 token**：周视图分布条、分组卡片只用 `globals.css` 既有语义 token，`tokens.test.ts` 的对比度配对无需改动。

**Rationale**：现有 28 个图标里没有左向 chevron，也没有表达「一周」的图标；补两个最小集合比用 CSS 旋转、字符箭头或复用语义不符的图标更清晰，且新增的是 SVG path 数据，不会触发 `glyph-audit.test.ts` 的正则。

**Alternatives considered**：① `chevron-right` 加 `rotate-180`——视觉可行但可访问名称与语义别扭，且 `Icon` 的 `className` 会被用于颜色继承，混用旋转增加理解成本；② 用 `arrow-left` 代替上一天——已有 `arrow-left` 是「返回」语义，与「上一天」不同；③ 引入图标库——新运行时依赖，违反宪章 V。

---

## R9. 复用既有读模型与组件

**Decision**：

- `src/features/tasks/queries.ts` **新增两个具名导出**（`listColumns`、`enrich`），供 `src/features/planning/queries.ts` 复用；不重构、不移动既有函数。计划/回顾视图仍返回 `TaskListItem` 裁剪读模型（[data-model.md](./data-model.md#读模型返回给客户端的裁剪字段)），标签与子任务进度沿用 `enrich` 的批量 `inArray` 补齐，避免 N+1。
- `TaskRow` 增加**可选** `completedAtLabel`（回顾视图显示完成时刻），不传时行为与现在完全一致；调整计划归属通过新的 `PlanTaskRow` 包裹 `TaskRow` + 一个 `<form action={setTaskPlan}>`（`<select name="planScope">` + 提交按钮），不改动 `TaskRow` 的完成/删除逻辑。
- `Composer` / `ComposerSlot` 增加**可选** `plan` prop，只负责注入 `planScope` / `planDay` / `planWeek` 三个隐藏字段；`requestId`、`useFormDraft`、`useOfflineGuard`、工具按钮、校验错误聚合全部原样复用。
- `TopBar`、`EmptyState`、`NavLink`、`popoverClass`/`anchorStyles` 直接复用；侧栏 `NAV` 增加两项，静态 fallback 走既有 `NavItems Item={StaticNavLink}`。

**Rationale**：这些组件已经承载无 JS、草稿、离线提示、可访问名称与 design token 行为，重写一套会同时违反宪章 IV 与 V；导出两个内部函数比把新查询塞进已经 370+ 行的 `tasks/queries.ts` 更小改动。

**Alternatives considered**：① 新建 `planning` 独立读模型与行组件——重复实现标签补齐、完成/撤销、popover 与无障碍，且 UI 与主列表会出现两套视觉；② 把 `listTasks` 扩展成支持计划筛选——让 FR-024 要求隔离的 URL 参数进入同一个 schema，筛选组合的回归面变大；③ 抽出通用 `TaskReadModel` 服务层——为两处使用创建抽象，违反宪章 V。

---

## R10. 测试策略

**Decision**：

- **单测**（`src/**/*.test.ts`）：`calendar.test.ts`（求周一、跨年周 2026-12-28 → 2027-01-03、`TZDate` 夏令时边界、半开区间）、`plan-url.test.ts`（`planHref` / `shiftPlanDate` / 跨月跨年 / 参数隔离）、`planning/validation.test.ts`（非法日期如 `2026-02-30`、非周一的 `plan_week`、非法 `scope/mode` 静默忽略、非法组合拒绝）。
- **集成测试**（`src/features/planning/planning.integration.test.ts`）：沿用 `src/test/db.ts` 临时库 + 全部迁移 + `next-mocks.ts`（含 `cookieStore.tz`）。构造 legacy 行验证 `0006` 回填；覆盖 FR-015/018/019/020 的撤销完成、回收站删除/恢复、重复实例分别计入、FR-017 两种口径差异；另加 1000 条 / 90 天的查询耗时断言（SC-003，参照 `tasks/performance.integration.test.ts`）。注意 `resetTestDb()` 只 DELETE 并重放预置标签，**不会重放回填语句**，legacy 行需用例自行构造。
- **E2E**：`plan-day.spec.ts`（US1）、`plan-week.spec.ts`（US2）、`plan-review.spec.ts`（US3+US4）、`plan-no-js.spec.ts`（拦截脚本，验证创建/完成/调整归属/日期跳转）、`plan-layout.spec.ts`（360px、44px 触控、纯键盘、浅色深色 axe）。全部走 Playwright 三视口。
- **确定性日期**：所有断言用显式 `date=` URL 参数，不依赖「今天」；「今天/本周」入口的断言由测试按真实当前时间 + `tz` cookie 计算期望值。**不用 `page.clock` 固定服务端时间**——`page.clock` 只影响浏览器，服务端的 `connection()` + `Date.now()` 仍取真实时间，固定它会造成前后不一致。
- **接入点**：`/plan` 的三个视图 URL 加入 `e2e/global-setup.ts` 的预热路径（否则 Turbopack 首次编译导致导航循环），并加入 `visual.spec.ts` / `layout.spec.ts` 的路径列表；`uniqueTitle()` 按 project 名隔离三视口数据。
- **门禁**：`pnpm check`（lint + typecheck + Vitest）、`pnpm build`（不得出现 blocking-route / blocking-prerender-runtime）、`pnpm test:e2e`，与既有 14 个 spec 一并跑，不跳过、不放宽。

**Rationale**：宪章 III 要求每个用户故事有覆盖三视口的 E2E，纯逻辑有 Vitest；`cacheComponents` 下新增路由若漏了 Suspense 或预热，问题只在 `pnpm build` / E2E 首次导航时暴露，因此把这两项写进 quickstart 的强制门禁。

**Alternatives considered**：① 只做 E2E、不做日历单测——DST 与跨年周边界靠真机时区很难稳定复现；② 用 `page.clock` 固定所有时间——服务端「今天」不受其控制，会产生假绿；③ 把回填验证交给手工走查——迁移只在全新数据库执行一次，漏了不会在开发中自然暴露。
