# TaskAgent

任务管理 Web 应用，移动端优先，支持添加到主屏幕（PWA manifest）。

## 技术栈

| 层     | 选型                                                         |
| ------ | ------------------------------------------------------------ |
| 框架   | Next.js 16（App Router、Server Components、Server Actions）  |
| UI     | React 19 + Tailwind CSS v4                                   |
| 数据库 | SQLite（本地文件）/ Turso（生产），Drizzle ORM               |
| 校验   | Zod 4（表单与 Server Action 共用）                           |
| 测试   | Vitest（单元）+ Playwright（E2E，桌面 + Android + iOS 视口） |
| 质量   | TypeScript strict、ESLint、Prettier、GitHub Actions CI       |

## 快速开始

```bash
pnpm install
cp .env.example .env      # 默认使用 ./data/local.db
pnpm db:migrate           # 建表
pnpm dev                  # http://localhost:3000
```

手机上调试：确保手机和电脑在同一局域网，访问 `pnpm dev` 输出的 Network 地址。

## 常用命令

| 命令                           | 说明                                                    |
| ------------------------------ | ------------------------------------------------------- |
| `pnpm dev` / `build` / `start` | 开发 / 构建 / 生产运行                                  |
| `pnpm check`                   | lint + 类型检查 + 单元测试                              |
| `pnpm test:e2e`                | Playwright E2E（首次需 `pnpm exec playwright install`） |
| `pnpm db:generate`             | 根据 `src/db/schema.ts` 生成迁移                        |
| `pnpm db:migrate`              | 执行迁移                                                |
| `pnpm db:studio`               | 打开 Drizzle Studio                                     |
| `pnpm format`                  | Prettier 格式化                                         |

## 目录结构

```
src/
  app/                 路由、布局、manifest、图标、API（/api/health）
  components/          UI 组件
  features/tasks/      任务模块：validation / queries（DAL）/ actions
  db/                  Drizzle schema 与数据库连接
  lib/env.ts           环境变量校验
drizzle/               SQL 迁移文件
e2e/                   Playwright 测试
```

## 部署

- **Vercel**：设置 `DATABASE_URL=libsql://...` 与 `DATABASE_AUTH_TOKEN`（Turso），部署前执行 `pnpm db:migrate`。
- **自托管 Node**：`pnpm build && pnpm start`；SQLite 文件需放在持久化磁盘上。多实例部署时设置 `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`。
