import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

/** 每个用例、每个视口唯一的任务标题，避免并行项目之间互相干扰 */
export function uniqueTitle(testInfo: TestInfo, prefix = "e2e") {
  return `${prefix}-${testInfo.project.name}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

export function composerInput(page: Page) {
  return page.getByRole("textbox", { name: "任务标题" });
}

/** 通过底部 Composer 创建任务，并等待它出现在列表中 */
export async function createTask(page: Page, title: string) {
  await composerInput(page).fill(title);
  await page.getByRole("button", { name: "添加任务" }).click();
  const row = taskRow(page, title);
  await expect(row).toBeVisible();
  return row;
}

export function taskRow(page: Page, title: string) {
  return page.getByRole("listitem").filter({ has: page.getByRole("link", { name: title }) });
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
}

export async function expectMinTouchTarget(locator: Locator, min = 44) {
  const count = await locator.count();
  for (let i = 0; i < count; i++) {
    const item = locator.nth(i);
    if (!(await item.isVisible())) continue;
    const box = await item.boundingBox();
    expect(box, "元素应可见并有尺寸").not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(min);
    expect(box!.height).toBeGreaterThanOrEqual(min);
  }
}
