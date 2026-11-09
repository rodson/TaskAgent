import { chromium, type FullConfig } from "@playwright/test";

/**
 * 预热开发服务器：Turbopack 按需编译，多个 worker 同时首次访问未编译的路由时，
 * 编译完成会触发整页重新加载，测试会卡在不断导航中。先用一个浏览器依次打开每个路由。
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) return;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // 不存在的任务 id 会返回 404，但同样会编译 /tasks/[id]
  const paths = [
    "/",
    "/trash",
    "/manage",
    `/tasks/${crypto.randomUUID()}`,
    "/?q=warmup",
    "/?due=today",
    "/plan?scope=day&mode=plan&date=2026-11-04",
    "/plan?scope=week&mode=plan&date=2026-11-02",
    "/plan?scope=week&mode=review&date=2026-11-02",
  ];
  // 每个路由打开两次：第一次触发编译（期间可能整页重新加载），第二次确认已稳定
  for (const round of [1, 2]) {
    for (const path of paths) {
      await page.goto(new URL(path, baseURL).toString(), { timeout: 120_000 });
      await page.waitForTimeout(round === 1 ? 2000 : 300);
    }
  }
  await browser.close();
}
