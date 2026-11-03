import { expect, test } from "@playwright/test";

import { composerInput, setComposerDue, taskRow, uniqueTitle } from "./helpers";

// 提醒是全局的（单用户应用）：并行运行的其他测试只要打开页面，就会把这条已到期的提醒显示并标记为已读。
// 因此本文件在单独的 Playwright 项目 "isolated" 中、其他项目全部完成后运行（见 playwright.config.ts）。
test.use({ timezoneId: "Asia/Shanghai" });

test("shows missed reminders once when the app is opened again", async ({
  context,
  page,
}, testInfo) => {
  // 第一个页面：拦截“标记为已显示”的请求（JSON 参数，非表单提交），提醒保持未读
  await page.route("**/*", (route) => {
    const request = route.request();
    const isForm = request.headers()["content-type"]?.startsWith("multipart/form-data");
    return request.method() === "POST" && !isForm ? route.abort() : route.continue();
  });
  await page.goto("/");
  const title = uniqueTitle(testInfo, "missed");
  await composerInput(page).fill(title);
  // 截止时间 2 分钟后、提前 5 分钟提醒 → 提醒时刻已过
  await setComposerDue(page, "2分钟后");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "设置提醒" }).click();
  await page.getByRole("radio", { name: "提前 5 分钟" }).check();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(taskRow(page, title)).toBeVisible();
  await page.close();

  const again = await context.newPage();
  await again.goto("/");
  const toast = again.getByRole("status").filter({ hasText: `${title} · 截止` });
  await expect(toast).toBeVisible();
  await expect(toast).toHaveCount(1);

  await again.reload();
  await expect(composerInput(again)).toBeVisible();
  // 给提醒组件留出加载与显示的时间，确认没有再次弹出
  await again.waitForTimeout(1000);
  await expect(toast).toHaveCount(0);
});
