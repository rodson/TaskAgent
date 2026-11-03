import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const ISOLATED = /(reminders-missed|trash-empty)\.spec\.ts/;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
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
    command: `pnpm db:migrate && pnpm exec next dev --port ${PORT}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    env: { DATABASE_URL: "file:./data/e2e.db", E2E: "1" },
  },
});
