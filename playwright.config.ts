import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const ISOLATED = /(reminders-missed|trash-empty)\.spec\.ts/;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  // 三个视口共用一个 dev server 和数据库；并发时 RSC 请求会排队甚至失败（Safari 回退整页导航），
  // 步骤较多的用例容易顶到超时。串行执行，并给重用例更宽的超时。
  workers: 1,
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  // dev server + WebKit 偶发会挂住一次导航（RSC 请求回退整页导航）；失败后重试一次即可，
  // CI 上重试两次。这是环境抖动，不是业务失败，避免整轮 E2E 因单个用例被判红。
  retries: process.env.CI ? 2 : 1,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL, trace: "on-first-retry" },
  // 桌面 + 移动端视口都跑一遍，保证移动端兼容
  projects: [
    { name: "desktop-chrome", use: { ...devices["Desktop Chrome"] }, testIgnore: ISOLATED },
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] }, testIgnore: ISOLATED },
    { name: "mobile-safari", use: { ...devices["iPhone 15"] }, testIgnore: ISOLATED },
    // 依赖全局状态（如提醒）的用例：等其他项目跑完后单独运行
    {
      name: "isolated",
      use: { ...devices["Pixel 7"] },
      testMatch: ISOLATED,
      dependencies: ["desktop-chrome", "mobile-chrome", "mobile-safari"],
    },
  ],
  webServer: {
    command: `node e2e/reset-db.mjs && pnpm db:migrate && pnpm exec next dev --port ${PORT}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    env: { DATABASE_URL: "file:./data/e2e.db", E2E: "1" },
  },
});
