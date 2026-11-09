# 契约：路由与 URL 参数（计划与回顾增补）

**Feature**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md) | **Research**: [research.md](../research.md)

本契约**增补** [001 routes.md](../../001-task-management/contracts/routes.md)：既有页面与 `/` 的 `listQuerySchema` 参数、cookie、Route Handler 全部不变。新增的 `/plan` 使用**独立的** `planQuerySchema`，两套参数互不继承、互不清空（FR-024）。

所有页面共用根布局；`/plan` 的数据读取与依赖 `searchParams` 的标题都在 `<Suspense>` 内，外壳可静态预渲染。

## 页面

| 路由              | 内容                                                                                                 | 需求                   |
| ----------------- | ---------------------------------------------------------------------------------------------------- | ---------------------- |
| `/`               | 既有任务列表（筛选 / 搜索 / 排序 / Composer）                                                        | 不变（FR-023）         |
| `/tasks/[id]`     | 既有任务详情与编辑；**新增显示并可编辑计划归属**                                                     | FR-002/003、US1 场景 4 |
| `/trash`          | 既有回收站                                                                                           | 不变（FR-020）         |
| `/manage`         | 既有标签与项目管理                                                                                   | 不变                   |
| **`/plan`**（新） | 日计划 / 周计划 / 日回顾 / 周回顾四视图，共用一个同步壳与两个 `<Suspense>`（视图内容、ComposerSlot） | US1–US4、FR-006        |

`/plan` 导出静态 `metadata: { title: "计划与回顾" }`，浏览器标签走根布局的 `%s · TaskAgent` 模板；视图标题是 `<TopBar>` 内的 `<h1>`，由请求参数派生，故在 Suspense 内的 async 组件里渲染，骨架给出静态占位标题。

## `/plan` 的查询参数

| 参数    | 取值                    | 多值 | 缺省           | 语义                                                                |
| ------- | ----------------------- | ---- | -------------- | ------------------------------------------------------------------- |
| `scope` | `day` \| `week`         | 否   | `day`          | 日视图 / 周视图                                                     |
| `mode`  | `plan` \| `review`      | 否   | `plan`         | 计划（按计划归属归集） / 回顾（按完成时间归集）                     |
| `date`  | `YYYY-MM-DD` 合法日历日 | 否   | 用户时区的今天 | `scope=day` 时即所选日；`scope=week` 时表示「包含该日的周一至周日」 |

四个视图的规范 URL（省略缺省参数也可）：

| 视图   | URL                                            | 用户故事 |
| ------ | ---------------------------------------------- | -------- |
| 日计划 | `/plan?scope=day&mode=plan&date=2026-11-04`    | US1      |
| 周计划 | `/plan?scope=week&mode=plan&date=2026-11-02`   | US2      |
| 日回顾 | `/plan?scope=day&mode=review&date=2026-11-04`  | US3      |
| 周回顾 | `/plan?scope=week&mode=review&date=2026-11-02` | US4      |

- 参数由 `src/features/planning/validation.ts` 的 `planQuerySchema` 解析：**非法值静默忽略按未设置处理**（如 `date=2026-02-30`、`scope=month`），未知参数一律丢弃；不复用 `listQuerySchema`，也不识别 `/` 的 `q/tag/project/priority/status/sort/undo/focus`。
- `date` 缺省时由服务端在请求时计算：`await connection()` 后 `Date.now()`，再用 `resolveTimeZone()` 的 `tz` cookie（缺失回退 `APP_TIMEZONE`）格式化为当地日历日。首访客户端 `<TimezoneSync>` 写入 cookie 后 `router.refresh()`，因此首屏可能短暂按回退时区渲染，与 001 R3 的既有行为一致。
- `scope=week` 时界面显示「2026年11月2日 - 11月8日」完整范围（含年份，跨年周按周一所在年份），`date` 可传该周内任意一天，服务端统一归一到周一用于查询与生成后续链接。

## 链接与导航（FR-028）

- 侧栏入口已移除：`今天` / `本周` 不再出现在主导航；日/周计划仍可分别通过 `/plan?scope=day&mode=plan` 与 `/plan?scope=week&mode=plan` 深链访问（不带 `date`，由服务端算当前日/周）。首页的“今天/本周”快捷筛选使用独立的 `due` 参数，不链到本路由。
- 四个视图之间切换（计划 ↔ 回顾、日 ↔ 周）**保持 `date` 不变**，只替换 `scope` / `mode`，满足 FR-028「从周三进入日回顾，看到的仍是周三」。
- 上一天 / 下一天：`shiftPlanDate(date, "day", ±1)`；上一周 / 下一周：`shiftPlanDate(date, "week", ±7)` 并归一到周一；`回到今天 / 回到本周` 链接不带 `date`。
- 跳转到任意日期：`<form method="get" action="/plan">` + `<input type="date" name="date">` + 隐藏的 `scope` / `mode` + 提交按钮「跳转」，无 JS 可用。
- 所有链接由纯函数 `plan-url.ts` 的 `planHref()` / `shiftPlanDate()` / `todayHref()` 生成，配套 `plan-url.test.ts`；服务端渲染的 `<Link>`，不使用 `useSearchParams` 做路由状态。

## 参数隔离（FR-024）

- 从 `/?tag=…&q=…` 跳到 `/plan` 时，筛选条件不生效、也不显示在 URL 上；从 `/plan` 返回 `/` 时使用用户在其他页面保留的 URL（`RememberListUrl` 既有机制），不清空其筛选条件。
- 首页新增的 `due=today|week` 只用于 `/` 按截止时间筛选；不会被 `planHref()` 继承，也不改变 `/plan` 的参数集合。
- 日／周视图不渲染 `SearchBox` / `FilterBar` / `ActiveFilters`，不调用 `listHref()`；新视图的链接构造只用 `plan-url.ts`。

## Cookie 与 Route Handlers

| 名称 | 写入方                | 内容                                                         | 本功能变化                                                                   |
| ---- | --------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `tz` | 既有 `<TimezoneSync>` | IANA 时区名，`isValidTimeZone` 校验，非法回退 `APP_TIMEZONE` | **不变**：计划日期本身是日历日不随时区变；回顾归集与缺省「今天」按此时区换算 |

**不新增 Route Handler**（宪章：Route Handler 仅用于外部调用方）；既有 `GET /api/health` 不变。

## 错误与边界

- 非法 `scope` / `mode` / `date` → 按缺省处理，不报错、不重定向（与 `listQuerySchema` 一致）。
- 所选日期或周没有任何任务 / 完成记录 → 200 + 空状态（FR-022），`date` 保持用户所选，不自动跳回今天。
- 任何写操作失败（校验错误、断网）→ 表单回填 `values` / `fieldErrors`，URL 不变，用户仍在当前视图（见 [server-actions.md](./server-actions.md)）。
