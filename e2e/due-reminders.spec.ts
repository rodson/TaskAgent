import { expect, test } from "@playwright/test";

import { composerInput, localInput, setComposerDue, taskRow, uniqueTitle } from "./helpers";

// US3：截止时间与提醒（quickstart「US3」）。浏览器与服务端时区一致（tz cookie）。
test.use({ timezoneId: "Asia/Shanghai" });

const preview = (page: import("@playwright/test").Page) =>
  page.locator('[id$="-due-status"]:visible');

test("previews relative times and rejects unknown phrases", async ({ page }, testInfo) => {
  await page.goto("/");
  await setComposerDue(page, "3天后");
  await expect(preview(page)).toContainText("（当天结束前）");
  await setComposerDue(page, "明天下午3点");
  await expect(preview(page)).toContainText("15:00");

  await setComposerDue(page, "过阵子");
  await expect(preview(page)).toContainText("无法识别");
  await page.keyboard.press("Escape");

  const title = uniqueTitle(testInfo, "bad-due");
  await composerInput(page).fill(title);
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "无法识别", visible: true }),
  ).toBeVisible();
  await expect(taskRow(page, title)).toHaveCount(0);
  await expect(composerInput(page)).toHaveValue(title);
});

test("shows a reminder in the app when it is due", async ({ page }, testInfo) => {
  await page.clock.install();
  await page.goto("/");
  const title = uniqueTitle(testInfo, "remind");
  await composerInput(page).fill(title);
  await setComposerDue(page, "3分钟后");
  await expect(preview(page)).toContainText("截止：");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "设置提醒" }).click();
  await page.getByRole("radio", { name: "准时" }).check();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(taskRow(page, title)).toBeVisible();

  const toast = page.getByRole("status").filter({ hasText: `${title} · 截止` });
  await expect(toast).toHaveCount(0);
  await page.clock.fastForward("03:05");
  await expect(toast).toBeVisible();
});

test("past due dates are flagged and cleared when moved to the future", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  const title = uniqueTitle(testInfo, "overdue");
  await composerInput(page).fill(title);
  await page.getByRole("button", { name: "设置截止时间" }).click();
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  await page.getByLabel("选择具体时间").fill(localInput(yesterday));
  // 保存前提示
  await expect(preview(page)).toContainText("截止时间早于当前时间");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(taskRow(page, title)).toContainText("已延期");

  await page.getByRole("link", { name: title }).click();
  await page
    .getByRole("textbox", { name: "截止时间（如：3天后、明天下午3点）" })
    .fill("明天下午3点");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();
  await page.goto("/");
  await expect(taskRow(page, title)).not.toContainText("已延期");
  await expect(taskRow(page, title)).toContainText("明天 15:00");
});
