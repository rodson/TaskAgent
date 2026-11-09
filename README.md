# TaskAgent

任务管理 Web 应用，移动端优先，支持添加到主屏幕（PWA manifest）。界面采用类 ChatGPT 的布局：左侧导航（手机上为抽屉）、居中的任务列表、底部圆角输入框。

## 功能

- **任务**：新建（底部输入框，回车提交）、编辑标题与备注、完成 / 撤销完成、删除后可撤销，回收站保留 30 天
- **分类**：标签（预置“工作 / 生活 / 学习”，可增删改）、项目（可归档）、优先级（高 / 中 / 低）、状态（待办 / 进行中，“已延期”自动判定）
- **筛选与搜索**：按标签、项目、优先级、状态组合筛选；“全部任务”页提供“全部 / 今天 / 本周”按截止时间的快捷筛选；按截止时间 / 优先级 / 创建时间排序，关键词搜索标题、备注与子任务
- **截止时间与提醒**：日期时间选择器或中文相对时间（“3天后”“明天下午3点”“下周一 9:00”），应用内提醒（应用未打开期间到期的提醒在下次打开时补显示）
- **重复任务**：每天 / 每周（可多选星期）/ 每月（按日期），完成后按实际完成时刻生成下一次
- **子任务**：单层子任务、上移 / 下移排序、进度百分比
- **按天 / 按周计划与回顾**：在指定日期直接安排任务，一周七天的安排与「待安排」清单；按完成时间查看每天 / 每周做完的任务，周回顾显示每日分布与计划完成比例。侧边栏不再提供「今天 / 本周」入口，计划与回顾页仍可通过 `/plan` 深链访问
- **可靠性**：页面脚本加载完成前也能提交核心操作；断网时明确提示且保留输入；提交途中断网后自动填回输入

本期为单用户、无登录，仅适合在本地或私有网络中使用（见 `specs/001-task-management/spec.md`）。

## 技术栈

| 层     | 选型                                                                |
| ------ | ------------------------------------------------------------------- |
| 框架   | Next.js 16（App Router、Server Components、Server Actions）         |
| UI     | React 19 + Tailwind CSS v4                                          |
| 数据库 | SQLite（本地文件）/ Turso（生产），Drizzle ORM                      |
| 校验   | Zod 4（表单与 Server Action 共用）                                  |
| 日期   | date-fns + @date-fns/tz（用户时区内的日历运算）                     |
| 测试   | Vitest（单元 + 集成）+ Playwright（E2E，桌面 + Android + iOS 视口） |
| 质量   | TypeScript strict、ESLint、Prettier、GitHub Actions CI              |

## 快速开始

```bash
pnpm install
cp .env.example .env      # 默认使用 ./data/local.db
pnpm db:migrate           # 建表、写入预置标签、迁移旧数据
pnpm dev                  # http://localhost:3000
```

手机上调试：确保手机和电脑在同一局域网，访问 `pnpm dev` 输出的 Network 地址。

### 环境变量

| 变量                  | 默认                   | 说明                                                       |
| --------------------- | ---------------------- | ---------------------------------------------------------- |
| `DATABASE_URL`        | `file:./data/local.db` | 本地 SQLite 文件，或 Turso 的 `libsql://` 地址             |
| `DATABASE_AUTH_TOKEN` | 空                     | 仅远程 libSQL / Turso 需要                                 |
| `APP_TIMEZONE`        | `Asia/Shanghai`        | 浏览器尚未上报时区（首次访问或脚本未加载）时使用的回退时区 |

## 常用命令

| 命令                           | 说明                                                    |
| ------------------------------ | ------------------------------------------------------- |
| `pnpm dev` / `build` / `start` | 开发 / 构建 / 生产运行                                  |
| `pnpm check`                   | lint + 类型检查 + Vitest（单元 + 集成）                 |
| `pnpm test:e2e`                | Playwright E2E（首次需 `pnpm exec playwright install`） |
| `pnpm db:generate`             | 根据 `src/db/schema.ts` 生成迁移                        |
| `pnpm db:migrate`              | 执行迁移                                                |
| `pnpm db:studio`               | 打开 Drizzle Studio                                     |
| `pnpm format`                  | Prettier 格式化                                         |

## 目录结构

```
src/
  app/                 路由（/、/plan、/tasks/[id]、/trash、/manage）、布局、manifest、图标、API（/api/health）
  components/          UI：shell（外壳）、composer（底部输入框）、tasks、planning（计划与回顾）、schedule（截止 / 提醒 / 重复）、manage、reminders
  features/
    tasks/             validation / queries（DAL）/ actions，以及纯函数：due-parser、recurrence、status、time
    planning/          计划归属的校验、日历运算、URL 生成、只读 DAL 与 setTaskPlan
    tags/ projects/    标签与项目
  db/                  Drizzle schema 与数据库连接
  lib/                 环境变量校验、表单工具
  test/                测试辅助（临时数据库、Next.js API mock）
drizzle/               SQL 迁移文件（0001 建表、0002 预置标签与旧数据回填、0003 删除旧列）
e2e/                   Playwright 测试
specs/                 需求、设计与任务清单（Spec Kit）
```

## 测试

- **单元测试**（`src/**/*.test.ts`）：相对时间解析、重复规则、状态派生、各 schema 等纯逻辑。
- **集成测试**（`src/**/*.integration.test.ts`）：在临时 SQLite 文件上执行全部迁移后调用 Server Action 与查询。
- **E2E**（`e2e/`）：每个用户故事的主流程，跑桌面、Android（Pixel 7）、iOS（iPhone 15）三个视口；
  `no-js.spec.ts` 拦截应用脚本，验证页面水合前核心操作可用。`pnpm test:e2e` 会自行启动开发服务器，
  同一目录下已有 `pnpm dev` 在运行时需先停止它（Next.js 不允许同时运行两个开发服务器）。
  运行前会清空并从迁移重建 `data/e2e.db`，三个视口串行执行（共用 dev server 与数据库，避免 RSC 请求竞争）；
  `e2e/global-setup.ts` 会先预热各路由；依赖全局状态的用例在 `isolated` 项目中最后单独运行
  （只跑部分视口时用 `pnpm exec playwright test --project=isolated --no-deps`）。

## 部署

- **Vercel**：设置 `DATABASE_URL=libsql://...` 与 `DATABASE_AUTH_TOKEN`（Turso），部署前执行 `pnpm db:migrate`。
- **自托管 Node**：`pnpm build && pnpm start`；SQLite 文件需放在持久化磁盘上。多实例部署时设置 `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`。
