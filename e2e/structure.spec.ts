import { expect, test } from "@playwright/test";

import { createTask, openSidebar, taskRow, uniqueTitle } from "./helpers";

// US3：更清晰的页面结构与入口（specs/002-visual-redesign）

test("there is a single search box and no duplicate sidebar shortcuts", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("searchbox", { name: "搜索任务" });
  await expect(search).toHaveCount(1);
  await expect(search).toBeVisible();

  const nav = await openSidebar(page);
  await expect(nav.getByRole("link", { name: "新建任务" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "搜索任务" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "今天", exact: true })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "本周", exact: true })).toHaveCount(0);
});

test("returning from a task keeps the list scroll position and filters", async ({
  page,
}, testInfo) => {
  // 需要先建一屏以上的任务
  test.slow();
  const prefix = uniqueTitle(testInfo, "scroll");
  await page.goto("/");
  for (let i = 0; i < 25; i++) await createTask(page, `${prefix}-${String(i).padStart(2, "0")}`);

  await page.goto(`/?priority=low&q=${encodeURIComponent(prefix)}`);
  const last = taskRow(page, `${prefix}-00`);
  await last.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(100);

  await last.getByRole("link", { name: `${prefix}-00` }).click();
  await expect(page).toHaveURL(/\/tasks\//);
  await page.getByRole("link", { name: "返回列表" }).click();

  await expect(page).toHaveURL(/priority=low/);
  await expect(page.getByRole("searchbox", { name: "搜索任务" })).toHaveValue(prefix);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 5);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThanOrEqual(4);
});

test("back link goes to the list when a task is opened directly", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "direct");
  await page.goto("/");
  const href = await (
    await createTask(page, title)
  )
    .getByRole("link", { name: title })
    .getAttribute("href");

  const fresh = await page.context().newPage();
  await fresh.goto(href!);
  await fresh.getByRole("link", { name: "返回列表" }).click();
  await expect(fresh).toHaveURL(/\/$/);
  await expect(fresh.getByRole("heading", { level: 1, name: "全部任务" })).toBeVisible();
});

test("menus open as a bottom sheet on phones", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "desktop-chrome", "底部面板只用于手机");
  await page.goto("/");
  await page.getByRole("button", { name: "设置优先级" }).click();
  const sheet = page
    .getByRole("radio", { name: "高", exact: true })
    .locator("xpath=ancestor::*[@popover][1]");
  await expect(sheet).toBeVisible();
  // 等滑入动画结束
  await page.waitForTimeout(300);
  const box = (await sheet.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(1);
  expect(Math.round(box.width)).toBe(viewport.width);

  // 点遮罩（弹层外）关闭
  await page.mouse.click(viewport.width / 2, 10);
  await expect(sheet).toBeHidden();
});

test("menus are anchored next to their button on desktop", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chrome", "锚定浮层只用于桌面");
  await page.goto("/");
  const button = page.getByRole("button", { name: "设置优先级" });
  await button.click();
  const panel = page
    .getByRole("radio", { name: "高", exact: true })
    .locator("xpath=ancestor::*[@popover][1]");
  await expect(panel).toBeVisible();
  const b = (await button.boundingBox())!;
  const p = (await panel.boundingBox())!;
  // 在按钮的正上方或正下方，而不是视口中央
  const gap = Math.min(Math.abs(p.y + p.height - b.y), Math.abs(p.y - (b.y + b.height)));
  expect(gap).toBeLessThanOrEqual(24);
});

test("an open menu is closed after navigating away and back", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "menu");
  await page.goto("/");
  const row = await createTask(page, title);
  await row.getByRole("button", { name: `更多操作：${title}` }).click();
  const menuItem = page.getByRole("button", { name: "删除", exact: true });
  await expect(menuItem).toBeVisible();

  await page.keyboard.press("Escape");
  const nav = await openSidebar(page);
  // 先重新打开菜单再离开：模拟“菜单开着时跳转”
  if ((await nav.isVisible()) && testInfo.project.name === "desktop-chrome") {
    await row.getByRole("button", { name: `更多操作：${title}` }).click();
    await expect(menuItem).toBeVisible();
  }
  await nav.getByRole("link", { name: "回收站" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "回收站" })).toBeVisible();
  // Safari 上返回时等 load 事件偶发挂起，用 domcontentloaded 判定返回完成
  await page.goBack({ waitUntil: "domcontentloaded" });
  await expect(taskRow(page, title)).toBeVisible();
  await expect(menuItem).toBeHidden();
});
