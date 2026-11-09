import { expect, test } from "@playwright/test";

import {
  composerInput,
  createTask,
  expectMinTouchTarget,
  expectNoHorizontalOverflow,
  openSidebar,
  taskRow,
  uniqueTitle,
} from "./helpers";

// 移动端优先（宪章 I、SC-008）与键盘可用（FR-034）

test("no page scrolls horizontally", async ({ page }, testInfo) => {
  await page.goto("/");
  await createTask(page, uniqueTitle(testInfo, "layout"));
  const href = await page.getByRole("listitem").getByRole("link").first().getAttribute("href");
  for (const path of [
    "/",
    "/?due=today",
    "/?due=week",
    href!,
    "/trash",
    "/manage",
    "/plan?scope=day&mode=plan&date=2026-11-04",
    "/plan?scope=week&mode=plan&date=2026-11-02",
    "/plan?scope=day&mode=review&date=2026-11-04",
    "/plan?scope=week&mode=review&date=2026-11-02",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test("touch targets are at least 44×44px", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "touch");
  await page.goto("/");
  const row = await createTask(page, title);

  await expectMinTouchTarget(page.getByRole("banner").getByRole("button"));
  await expectMinTouchTarget(page.getByRole("banner").getByRole("link"));
  await expectMinTouchTarget(page.getByRole("form", { name: "新建任务" }).getByRole("button"));
  await expectMinTouchTarget(row.getByRole("button"));
  // 列表工具栏（002 US3）：筛选、排序按钮
  await expectMinTouchTarget(page.getByRole("button", { name: /^筛选/ }));
  await expectMinTouchTarget(page.getByRole("button", { name: /^排序：/ }));
  await expectMinTouchTarget(
    page.getByRole("group", { name: "按截止时间快捷筛选" }).getByRole("link"),
  );

  // 已生效的筛选条件（002 US2）
  await page.goto("/?priority=low");
  const active = page.getByRole("list", { name: "已生效的筛选条件" }).getByRole("link");
  await expect(active.first()).toBeVisible();
  for (let i = 0; i < (await active.count()); i++) {
    expect((await active.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }

  const nav = await openSidebar(page);
  const links = nav.getByRole("link");
  for (let i = 0; i < (await links.count()); i++) {
    const box = await links.nth(i).boundingBox();
    if (box) expect(box.height).toBeGreaterThanOrEqual(44);
  }
});

test("core flows work with the keyboard only", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "kbd");
  await page.goto("/");

  // 新建：聚焦输入框，回车提交
  await composerInput(page).focus();
  await page.keyboard.type(title);
  await page.keyboard.press("Enter");
  await expect(taskRow(page, title)).toBeVisible();

  // 筛选：打开面板，Esc 关闭
  await page.getByRole("button", { name: "筛选" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("checkbox", { name: "高", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("checkbox", { name: "高", exact: true })).toBeHidden();

  // 完成：聚焦复选按钮，空格键
  await taskRow(page, title)
    .getByRole("button", { name: `标记为已完成：${title}` })
    .focus();
  await page.keyboard.press("Space");
  // 完成后移入默认折叠的“已完成”分组
  await expect(page.getByRole("button", { name: `标记为已完成：${title}` })).toHaveCount(0);

  // 侧栏：移动端用键盘打开抽屉，Esc 关闭
  const toggle = page.getByRole("button", { name: "打开侧栏" });
  const nav = page.getByRole("navigation", { name: "主导航" });
  if (!(await nav.isVisible())) {
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(nav).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(nav).toBeHidden();
  }
});
