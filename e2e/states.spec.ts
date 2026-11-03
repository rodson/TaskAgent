import { expect, test } from "@playwright/test";

import { createTask, taskRow, uniqueTitle } from "./helpers";

// US4：空状态、加载与反馈（specs/002-visual-redesign）。
// “全部任务为空”“已延期为空”需要整个数据库为空，共享数据库的 E2E 无法稳定构造，由 quickstart 人工走查覆盖；
// 空回收站见 trash-empty.spec.ts（在 isolated 项目中单独运行）。

test("search without results explains why and offers to clear", async ({ page }, testInfo) => {
  await page.goto(`/?q=${encodeURIComponent(`没有这个-${uniqueTitle(testInfo)}`)}`);
  await expect(page.getByText("没有符合条件的任务。")).toBeVisible();
  await page.getByRole("link", { name: "清除筛选/搜索" }).click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(page.getByText("没有符合条件的任务。")).toBeHidden();
  await expect(page.getByRole("searchbox", { name: "搜索任务" })).toHaveValue("");
});

test("deleting shows a toast with an icon and an undo button", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "toast");
  await page.goto("/");
  const row = await createTask(page, title);
  await row.getByRole("button", { name: `更多操作：${title}` }).click();
  await page.getByRole("button", { name: "删除", exact: true }).click();

  const toast = page
    .getByRole("status")
    .locator("div")
    .filter({ hasText: `已删除「${title}」` })
    .last();
  await expect(toast).toBeVisible();
  await expect(toast.locator("svg").first()).toBeVisible();
  await toast.getByRole("button", { name: "撤销" }).click();
  await expect(taskRow(page, title)).toBeVisible();
});

test("the list loads without noticeable layout shift", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile-safari", "WebKit 不支持 layout-shift 性能条目");
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[]) {
        if (!entry.hadRecentInput) w.__cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/");
  await expect(page.getByRole("list", { name: "任务" })).toBeVisible();
  await page.waitForTimeout(500);
  const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
  expect(cls).toBeLessThan(0.1);
});
