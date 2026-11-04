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

/**
 * 预置 tz cookie（与浏览器的 Asia/Shanghai 一致），让 TimezoneSync 认为无需刷新，
 * 避免首访 router.refresh() 与测试里的 page.goto 抢导航（WebKit 上会导致
 * "interrupted by another navigation"）。值与服务端 APP_TIMEZONE 回退一致。
 */
export const planStorageState = {
  cookies: [
    {
      name: "tz",
      value: "Asia%2FShanghai",
      domain: "localhost",
      path: "/",
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: "Lax" as const,
    },
  ],
  origins: [],
};

export type PlanScope = "day" | "week";
export type PlanMode = "plan" | "review";

/** /plan 的规范 URL：只带 scope/mode/date，不带入首页的筛选参数（FR-024） */
export function planUrl({ scope, mode, date }: { scope: PlanScope; mode: PlanMode; date: string }) {
  return `/plan?scope=${scope}&mode=${mode}&date=${date}`;
}

/** 打开对应日期的日计划 URL，用 Composer 创建任务（隐藏计划字段由页面注入） */
export async function createPlannedTask(
  page: Page,
  { date, title }: { date: string; title: string },
) {
  await page.goto(planUrl({ scope: "day", mode: "plan", date }));
  await composerInput(page).fill(title);
  await page.getByRole("button", { name: "添加任务" }).click();
  const row = taskRow(page, title);
  await expect(row).toBeVisible();
  return row;
}

/**
 * 用任务行的「计划归属」下拉调整归属并保存。
 * scope 为 combobox 里某个 option 的可访问名称（如「无计划」「本周待安排」「周五 11月6日」），
 * 也可传正则以匹配跨周选项；不依赖 option 的 value 编码，无 JS 时同样可用。
 */
export async function setPlanFor(page: Page, title: string, scope: string | RegExp) {
  const combo = page.getByRole("combobox", { name: `计划归属：${title}` });
  if (typeof scope === "string") {
    await combo.selectOption({ label: scope });
  } else {
    const value = await combo.evaluate(
      (el, { source, flags }) => {
        const re = new RegExp(source, flags);
        const option = Array.from((el as HTMLSelectElement).options).find((o) =>
          re.test(o.textContent?.trim() ?? ""),
        );
        return option?.value ?? "";
      },
      { source: scope.source, flags: scope.flags },
    );
    await combo.selectOption(value);
  }
  await page.getByRole("button", { name: `保存计划：${title}` }).click();
}
