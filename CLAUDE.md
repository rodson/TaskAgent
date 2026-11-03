@AGENTS.md

# TaskAgent 项目约定

- 技术栈：Next.js 16（App Router，`cacheComponents` 已开启）+ React 19 + TypeScript + Tailwind CSS v4 + Drizzle ORM + libSQL/SQLite + Zod
- 包管理器：pnpm（Node >= 22）
- 目录：
  - `src/app/` 路由与页面；`src/components/` UI 组件
  - `src/features/<feature>/` 按业务划分：`validation.ts`（Zod，前后端共用）、`queries.ts`（只读 DAL，`server-only`）、`actions.ts`（Server Actions）
  - `src/db/` Drizzle schema 与连接；改 schema 后运行 `pnpm db:generate && pnpm db:migrate`
- 规则：
  - 未缓存的数据读取必须放在 `<Suspense>` 内，否则构建报 blocking-route
  - 每个 Server Action 都要校验输入（Zod），接入登录后还要校验会话与资源归属
  - 移动端优先：触控目标 ≥ 44px（`min-h-11` / `size-11`），输入框字号 ≥ 16px，使用 `env(safe-area-inset-*)`
  - 图标只用 `src/components/ui/icon.tsx` 的 `<Icon>`，禁止用表情或 Unicode 符号字符作图标（`src/components/glyph-audit.test.ts` 守护）
  - 颜色、字号、圆角只用 `globals.css` 的语义 token（`bg-hover`、`bg-selected`、`border-border-strong`、`text-body`、`text-meta` 等，见 `specs/002-visual-redesign/data-model.md`）；对比度由 `src/app/tokens.test.ts` 守护
- 提交前：`pnpm check`（lint + typecheck + 单测）；涉及 UI 时跑 `pnpm test:e2e`（含桌面与移动端视口）
