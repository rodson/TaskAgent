# 契约：路由与 URL 参数

**Feature**: [spec.md](../spec.md)

所有页面共用根布局（ChatGPT 风格外壳，见 [ui-shell.md](./ui-shell.md)）。所有数据读取在 `<Suspense>` 内，外壳可静态预渲染。

## 页面

| 路由 | 内容 | 需求 |
|------|------|------|
| `/` | 任务列表：未完成任务 + 底部折叠的“已完成（N）”分组；顶部筛选/排序/搜索；底部 Composer | US1、US2、FR-016、036、037 |
| `/tasks/[id]` | 任务详情与编辑：标题、备注、状态、优先级、标签、项目、截止时间、提醒、重复规则、子任务；完成/删除操作 | FR-002、029–032 |
| `/trash` | 回收站：已删除任务（显示“X 天后彻底删除”），恢复 / 彻底删除 | FR-006、007 |
| `/manage` | 标签与项目管理：新建、重命名、归档、删除 | FR-009、011、012 |

不存在或已在回收站的任务访问 `/tasks/[id]` → `notFound()`。

## `/` 的查询参数

| 参数 | 取值 | 多值 | 语义 |
|------|------|------|------|
| `q` | 1–100 字符 | 否 | 关键词搜索（FR-037）；空白视为未设置 |
| `tag` | 标签 id | 是 | 同维度“或” |
| `project` | 项目 id | 否 | 仅看该项目（含归档项目）；页头显示“已完成 X / 共 Y” |
| `priority` | `high\|medium\|low` | 是 | 同维度“或” |
| `status` | `todo\|in_progress\|overdue\|done` | 是 | 按显示状态匹配；含 `done` 时已完成任务直接出现在结果中而非折叠分组 |
| `sort` | `due`（默认）\|`priority`\|`created` | 否 | `due`：有截止时间的按升序在前，无截止时间的按创建时间倒序在后 |
| `undo` | 任务 id | 否 | 无 JS 删除后的“撤销”横幅（research R8） |

- 不同参数之间为“且”（FR-016）。非法参数值静默忽略（不报错，按未设置处理），由 `src/features/tasks/validation.ts` 中的 `listQuerySchema` 解析。
- 侧栏链接即预设参数：“已延期” = `/?status=overdue`；项目 = `/?project=<id>`；标签 = `/?tag=<id>`。
- 筛选面板为 `method="get"` 的 `<form>`，无 JS 时提交即生效；有 JS 时改动后 `router.replace` 即时更新。

## Route Handlers

| 路由 | 用途 |
|------|------|
| `GET /api/health` | 已有，探活；不变 |

本功能不新增 Route Handler（宪章：Route Handler 仅用于外部调用方）。

## Cookie

| 名称 | 写入方 | 内容 | 用途 |
|------|--------|------|------|
| `tz` | 客户端 `<TimezoneSync>` | IANA 时区名，服务端用 `Intl.supportedValuesOf("timeZone")` 校验，非法则回退 `APP_TIMEZONE` | 日期格式化与相对时间解析（research R3） |
