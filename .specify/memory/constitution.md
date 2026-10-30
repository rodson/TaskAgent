<!--
Sync Impact Report
- Version change: (unversioned template) → 1.0.0
- Modified principles (placeholder → defined):
  - [PRINCIPLE_1_NAME] → I. 移动端优先（Mobile-First）
  - [PRINCIPLE_2_NAME] → II. 服务端是可信边界（Server as Trust Boundary）
  - [PRINCIPLE_3_NAME] → III. 测试即门禁（Tests Gate Every Change）
  - [PRINCIPLE_4_NAME] → IV. 渐进增强与可访问性（Progressive Enhancement & Accessibility）
  - [PRINCIPLE_5_NAME] → V. 简单优先（Simplicity First）
- Added sections: 技术约束；开发流程与质量门禁；治理
- Removed sections: none
- Templates requiring updates: none (plan/spec/tasks templates read the constitution at runtime)
- Follow-up TODOs: none
-->

# TaskAgent Constitution

## Core Principles

### I. 移动端优先（Mobile-First）

TaskAgent 主要在手机上使用，所有界面必须先按小屏设计，再向大屏扩展。

- 布局必须从 360px 宽度起可用，任何页面在移动端视口下不得出现横向滚动。
- 可点击目标必须不小于 44×44px；文本输入框字号必须不小于 16px，防止 iOS 聚焦缩放。
- 固定在顶部或底部的元素必须使用 `env(safe-area-inset-*)` 避开刘海与 Home 指示条；
  全屏高度使用 `dvh` 而非 `vh`。
- 交互不得依赖 hover；hover 只能作为增强。
- 每个面向用户的流程必须在 Android（Chromium）与 iOS（WebKit）移动端视口下验证通过。

理由：桌面优先再"适配"的界面在手机上往往难用，且问题多在上线后才暴露。

### II. 服务端是可信边界（Server as Trust Boundary）

客户端传来的任何数据都不可信，所有写操作的安全性由服务端保证。

- 每个 Server Action 与 Route Handler 必须用 Zod 校验全部输入后才能访问数据库。
- 校验规则必须定义在 `src/features/<feature>/validation.ts`，前后端共用，不得各写一份。
- 接入身份认证后，每个 Server Action 必须在内部校验会话与资源归属；
  页面层面的访问控制不构成安全边界。
- 数据读取必须经过 `server-only` 的数据访问层（`queries.ts`），
  返回给客户端的数据必须裁剪为界面所需字段，不得直接返回原始数据库记录。
- 密钥与连接信息只能来自经 `src/lib/env.ts` 校验的环境变量，不得提交到仓库。

理由：Server Action 本质是可被任意调用的 POST 接口，只靠界面限制等于没有限制。

### III. 测试即门禁（Tests Gate Every Change）

没有通过自动化检查的改动不得合入 `main`。

- `pnpm check`（lint + 类型检查 + 单元测试）与 `pnpm build` 必须通过。
- 校验规则与纯业务逻辑必须有 Vitest 单元测试。
- 每个用户故事的主流程必须有 Playwright E2E 测试，覆盖桌面、Android、iOS 三个视口。
- 修复缺陷时必须先补一个能复现该缺陷的测试。
- 不得为了让 CI 通过而跳过、删除或放宽已有测试，除非对应需求已被正式移除。

理由：任务管理应用的价值在于可靠，回归问题会直接导致用户丢失数据。

### IV. 渐进增强与可访问性（Progressive Enhancement & Accessibility）

核心操作必须在网络慢、JS 未加载完成时依然可靠。

- 创建、完成、删除等核心操作必须通过 `<form action>` 实现，在 JavaScript 未加载时仍可提交。
- 页面水合完成前用户输入的内容不得被清空或丢失；校验失败时必须保留用户输入。
- 所有表单控件必须有可访问名称（`<label>` 或 `aria-label`），错误信息必须通过
  `role="alert"` 或 `aria-describedby` 关联到对应控件。
- 状态不得仅靠颜色表达；所有交互必须可用键盘完成。
- 未缓存的数据读取必须放在 `<Suspense>` 内并提供加载占位，保证页面外壳可立即显示。

理由：移动网络下水合延迟很常见，依赖 JS 才能工作的表单会在这段时间内静默失败。

### V. 简单优先（Simplicity First）

只为当前已确认的需求写代码，复杂度必须有理由。

- 技术栈以"技术约束"一节为准；引入新的运行时依赖必须在 plan.md 中说明理由，
  并说明为何现有技术栈无法满足。
- 代码按业务功能组织在 `src/features/<feature>/` 下；不得为"将来可能用到"创建抽象层、
  通用框架或配置项。
- 优先使用平台与框架自带能力（HTML 表单校验、React 19 表单 action、Next.js 缓存），
  再考虑第三方库。
- 违反本原则的设计必须记录在 plan.md 的 Complexity Tracking 中并说明被拒绝的更简单方案。

理由：小团队的主要风险是维护成本，而非功能不够灵活。

## 技术约束

- **运行时**：Node.js ≥ 22，包管理器固定为 pnpm。
- **框架**：Next.js 16 App Router，开启 `cacheComponents`；不得使用 Pages Router 或 `runtime` 段配置。
- **语言**：TypeScript strict 模式；不得使用 `any` 绕过类型检查，确有必要时须注释说明。
- **UI**：React 19 + Tailwind CSS v4；颜色使用 `globals.css` 中定义的语义化设计变量，
  必须同时支持浅色与深色模式。
- **数据**：Drizzle ORM + libSQL（本地 SQLite 文件，生产 Turso）。schema 变更必须通过
  `pnpm db:generate` 生成迁移文件并提交，不得手动修改已提交的迁移。
- **变更数据**：写操作统一使用 Server Actions；Route Handler 仅用于外部调用方（探活、Webhook 等）。
- **PWA**：必须维护 Web App Manifest 与主屏幕图标，保证可"添加到主屏幕"。

## 开发流程与质量门禁

- 新功能按 Spec Kit 流程推进：`/speckit-specify` → `/speckit-clarify`（按需）→ `/speckit-plan`
  → `/speckit-tasks` → `/speckit-implement`。plan.md 的 Constitution Check 必须逐条对照本文件。
- 每个功能在独立分支开发，通过 Pull Request 合入 `main`；CI（format、check、build、E2E）
  全部通过后方可合并。
- 代码评审必须确认：输入校验与鉴权（原则 II）、移动端视口下的 E2E（原则 I、III）、
  无 JS 时核心表单可用（原则 IV）、新增依赖或抽象有理由（原则 V）。
- 日常开发约定记录在 `CLAUDE.md`；与本文件冲突时以本文件为准。

## Governance

- 本宪章优先于其他所有开发约定、模板与习惯做法。
- **修订流程**：修订须通过 Pull Request 提交，说明修改内容、原因及对现有代码的影响；
  若修订导致现有代码不合规，须在同一 PR 中附带迁移计划或后续任务。
- **版本规则**（语义化版本）：
  - MAJOR：删除原则，或以不兼容方式重新定义原则；
  - MINOR：新增原则或章节，或实质性扩充现有要求；
  - PATCH：措辞澄清、错别字修正等不改变含义的调整。
- **合规审查**：每次 `/speckit-plan` 须执行 Constitution Check；每次 PR 评审须核对上述质量门禁；
  `/speckit-analyze` 发现的宪章冲突一律视为 CRITICAL，必须先解决再实施。

**Version**: 1.0.0 | **Ratified**: 2026-10-30 | **Last Amended**: 2026-10-30
