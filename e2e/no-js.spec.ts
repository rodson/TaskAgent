import { expect, test } from "@playwright/test";

import { composerInput, taskRow, uniqueTitle } from "./helpers";

// 渐进增强：页面脚本未加载（水合前）时核心操作（创建、完成、删除与撤销）仍可用（宪章 IV）。
// 不能用 javaScriptEnabled: false：开启 Cache Components 后，<Suspense> 内的动态内容靠 React
// 的内联脚本插入页面，完全禁用 JS 时只能看到占位。这里拦截应用的脚本包，页面永远不会水合，
// 但内联脚本照常执行——与移动网络下“脚本尚未下载完”的真实情况一致。
test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "script" ? route.abort() : route.continue(),
  );
});

test("quick filters work without JavaScript", async ({ page }) => {
  await page.goto("/");
  const filters = page.getByRole("group", { name: "按截止时间快捷筛选" });

  await filters.getByRole("link", { name: "今天", exact: true }).click();
  await expect(page).toHaveURL(/due=today/);
  await expect(filters.getByRole("link", { name: "今天", exact: true })).toHaveAttribute(
    "aria-current",
    "true",
  );
});

test("creates, completes, deletes and undoes without JavaScript", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "nojs");
  await page.goto("/");

  await composerInput(page).fill(title);
  await page.getByRole("button", { name: "添加任务" }).click();
  const row = taskRow(page, title);
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: `标记为已完成：${title}` }).click();
  const completedGroup = page.locator("details", { hasText: /已完成（\d+）/ });
  await completedGroup.locator("summary").click();
  const doneRow = completedGroup.getByRole("listitem").filter({ hasText: title });
  await expect(doneRow.getByRole("button", { name: `标记为未完成：${title}` })).toBeVisible();

  // “⋯”菜单是原生 popover，无 JS 也能打开
  await doneRow.getByRole("button", { name: `更多操作：${title}` }).click();
  await page.getByRole("button", { name: "删除", exact: true }).click();

  await expect(page).toHaveURL(/\?undo=/);
  const banner = page.getByRole("status").filter({ hasText: `已删除「${title}」` });
  await banner.getByRole("button", { name: "撤销" }).click();
  await completedGroup.locator("summary").click();
  await expect(completedGroup.getByRole("link", { name: title })).toBeVisible();
});
