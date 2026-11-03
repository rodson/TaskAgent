import { expect, test, type Locator } from "@playwright/test";

import { composerInput } from "./helpers";

// US2：一眼看懂、点得准的操作控件（specs/002-visual-redesign）

test("聚焦的文本输入框只显示一层焦点提示", async ({ page }) => {
  await page.goto("/");
  const borderColor = (locator: Locator) =>
    locator.evaluate((el) => getComputedStyle(el).borderTopColor);

  // 无边框的 Composer：靠容器边框变色提示焦点，不再叠加 outline
  const form = page.locator('form[aria-label="新建任务"]');
  const idle = await borderColor(form);
  const input = composerInput(page);
  await input.focus();
  await expect(input).toHaveCSS("outline-style", "none");
  expect(await borderColor(form)).not.toBe(idle);

  // 有边框的搜索框：只在自身边框上变色
  const search = page.getByRole("searchbox", { name: "搜索任务" });
  const searchIdle = await borderColor(search);
  await search.focus();
  await expect(search).toHaveCSS("outline-style", "none");
  expect(await borderColor(search)).not.toBe(searchIdle);
});

test("icon buttons show a text tooltip on hover and keyboard focus", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chrome", "悬停提示只在有鼠标的设备上显示");
  await page.goto("/");
  const tooltip = page.locator(".tooltip");

  await page.getByRole("button", { name: "设置截止时间" }).hover();
  await expect(tooltip).toHaveText("截止时间");
  await expect(tooltip).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(tooltip).toBeHidden();

  // 键盘：从截止时间按钮依次 Tab 到优先级按钮（重复、提醒在未设截止时间时禁用，会被跳过）
  await page.getByRole("button", { name: "设置截止时间" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "设置优先级" })).toBeFocused();
  await expect(tooltip).toHaveText("优先级");
  await expect(tooltip).toBeVisible();
});

test("composer marks a set option and shows it as a clearable chip", async ({ page }) => {
  await page.goto("/");
  await composerInput(page).fill("controls");
  const button = page.getByRole("button", { name: "设置优先级" });
  await expect(button).not.toHaveAttribute("data-active");

  await button.click();
  await page.getByRole("radio", { name: "高", exact: true }).check();
  await page.keyboard.press("Escape");

  await expect(button).toHaveAttribute("data-active");
  const clear = page.getByRole("button", { name: "清除优先级" });
  await expect(clear).toBeVisible();
  await clear.click();
  await expect(clear).toBeHidden();
  await expect(button).not.toHaveAttribute("data-active");
});

test("active filters are listed and can be removed one by one", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "筛选" }).click();
  // 每次勾选都会立即更新地址；等地址生效后再勾下一个，避免复选框被同步回旧状态
  await page.getByRole("checkbox", { name: "高", exact: true }).check();
  await expect(page).toHaveURL(/priority=high/);
  await page.getByRole("checkbox", { name: "工作", exact: true }).check();
  await expect(page).toHaveURL(/tag=/);
  await page.keyboard.press("Escape");

  await expect(page.getByRole("button", { name: "筛选（2）" })).toBeVisible();
  const active = page.getByRole("list", { name: "已生效的筛选条件" });
  await expect(active.getByRole("link", { name: "移除筛选：工作" })).toBeVisible();

  await active.getByRole("link", { name: "移除筛选：高" }).click();
  await expect(page.getByRole("button", { name: "筛选（1）" })).toBeVisible();
  await expect(active.getByRole("link", { name: "移除筛选：高" })).toHaveCount(0);

  await page.getByRole("link", { name: "清除全部" }).click();
  await expect(active).toHaveCount(0);
  await expect(page.getByRole("button", { name: "筛选", exact: true })).toBeVisible();
});
