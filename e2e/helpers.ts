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

/** 短随机后缀（标签名最多 20 字符） */
export function shortId() {
  return Math.random().toString(36).slice(2, 8);
}

/** 移动端侧栏是抽屉，需要先打开；桌面端常驻 */
export async function openSidebar(page: Page) {
  const nav = page.getByRole("navigation", { name: "主导航" });
  if (!(await nav.isVisible())) await page.getByRole("button", { name: "打开侧栏" }).click();
  await expect(nav).toBeVisible();
  return nav;
}

/** 通过 Composer 创建带分类的任务 */
export async function createTaskWith(
  page: Page,
  title: string,
  options: { priority?: "高" | "中" | "低"; tags?: string[] } = {},
) {
  await composerInput(page).fill(title);
  if (options.priority) {
    await page.getByRole("button", { name: "设置优先级" }).click();
    await page.getByRole("radio", { name: options.priority, exact: true }).check();
    await page.keyboard.press("Escape");
  }
  if (options.tags?.length) {
    await page.getByRole("button", { name: "选择标签" }).click();
    for (const tag of options.tags)
      await page.getByRole("checkbox", { name: tag, exact: true }).check();
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(taskRow(page, title)).toBeVisible();
}

/** 在管理页新建标签或项目 */
export async function createNamed(page: Page, noun: "标签" | "项目", name: string) {
  await page.goto(noun === "标签" ? "/manage#tags" : "/manage#projects");
  await page.getByRole("textbox", { name: `新${noun}名称` }).fill(name);
  await page.getByRole("button", { name: `新建${noun}` }).click();
  await expect(page.getByRole("textbox", { name: `${noun}名称：${name}` })).toBeVisible();
}

/** 打开 Composer 的截止时间弹出层并输入相对时间 */
export async function setComposerDue(page: Page, text: string) {
  const input = page.getByRole("textbox", { name: "截止时间（如：3天后、明天下午3点）" });
  // 弹出层已打开时再点触发按钮会把它关上（原生 popover 的切换行为）
  if (!(await input.isVisible())) await page.getByRole("button", { name: "设置截止时间" }).click();
  await input.fill(text);
}

/** datetime-local 的值（浏览器本地时区） */
export function localInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
