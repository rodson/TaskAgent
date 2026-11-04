import { expect, test } from "@playwright/test";

import {
  composerInput,
  createPlannedTask,
  planUrl,
  setComposerDue,
  setPlanFor,
  taskRow,
  uniqueTitle,
  planStorageState,
} from "./helpers";

// US1：按天制定任务（quickstart「US1」1–7 步）。所有断言用显式 date=，不依赖「今天」。
// 浏览器时区与 APP_TIMEZONE 回退一致，保证截止时间解析与计划日期不受首访 tz cookie 影响。
test.use({ timezoneId: "Asia/Shanghai", storageState: planStorageState });

const DAY = "2026-11-04";
const NEXT_DAY = "2026-11-05";
const FRIDAY = "2026-11-06";
// 仅用于空状态断言：没有其它用例在这个日期创建任务，三视口都只读，保持为空。
const CLEAN_DAY = "2027-06-15";

test("an empty day shows the empty state and an add-task entry", async ({ page }) => {
  await page.goto(planUrl({ scope: "day", mode: "plan", date: CLEAN_DAY }));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("这一天还没有任务")).toBeVisible();
  await expect(page.getByRole("link", { name: "添加任务" })).toBeVisible();
  await expect(page.getByRole("link", { name: "回到今天" })).toBeVisible();
});

test("a task created on one day does not appear on another day", async ({ page }, testInfo) => {
  const onDay = uniqueTitle(testInfo, "d4");
  const onNext = uniqueTitle(testInfo, "d5");

  await createPlannedTask(page, { date: DAY, title: onDay });
  await page.goto(planUrl({ scope: "day", mode: "plan", date: NEXT_DAY }));
  await expect(page.getByRole("link", { name: onDay })).toHaveCount(0);

  await createPlannedTask(page, { date: NEXT_DAY, title: onNext });
  await page.goto(planUrl({ scope: "day", mode: "plan", date: DAY }));
  await expect(page.getByRole("link", { name: onDay })).toBeVisible();
  await expect(page.getByRole("link", { name: onNext })).toHaveCount(0);
});

test("a blank title is rejected and the typed value is kept", async ({ page }) => {
  await page.goto(planUrl({ scope: "day", mode: "plan", date: DAY }));
  const input = composerInput(page);
  await input.fill("   ");
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "请输入任务标题" })).toBeVisible();
  await expect(input).toHaveValue("   ");
});

test("the detail page shows the plan date and due date as independent values", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "independent");
  await page.goto(planUrl({ scope: "day", mode: "plan", date: DAY }));
  await composerInput(page).fill(title);
  await setComposerDue(page, "明天下午3点");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(taskRow(page, title)).toBeVisible();

  const href = await page.getByRole("link", { name: title }).getAttribute("href");
  await page.getByRole("link", { name: title }).click();

  // 两个字段分别显示：带具体时刻的截止时间预填在 datetime-local「选择具体时间」，
  // 相对时间文本框按 001 既有行为为空；计划归属是另一个独立的 combobox。
  // 从 /plan 经 <Link> 客户端导航过来时，Next 会把 /plan 的 DOM（含 Composer）隐藏保留，
  // 因此同名控件有两份；.first() 取当前详情页表单中可见的那一份。
  const due = page.getByLabel("选择具体时间").first();
  const dueText = page.getByRole("textbox", { name: "截止时间（如：3天后、明天下午3点）" }).first();
  await expect(due).toBeVisible();
  await expect(dueText).toBeVisible();
  await expect(page.getByRole("combobox", { name: /计划归属|计划日期/ }).first()).toBeVisible();
  const dueValue = await due.inputValue();
  expect(dueValue).not.toBe("");

  // 只改计划日期：截止时间不变（重新打开详情仍是同一个 datetime-local 值）。
  await page.goto(planUrl({ scope: "day", mode: "plan", date: DAY }));
  await setPlanFor(page, title, "周五 11月6日");
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
  await page.goto(planUrl({ scope: "day", mode: "plan", date: FRIDAY }));
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await page.goto(href!);
  await expect(due).toHaveValue(dueValue);

  // 只改截止时间：计划日期不变（仍在 11月6日，不回到 11月4日）。
  await dueText.fill("3天后");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();
  await page.goto(planUrl({ scope: "day", mode: "plan", date: FRIDAY }));
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  await page.goto(planUrl({ scope: "day", mode: "plan", date: DAY }));
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});

test("previous/next day, date jump and back-to-today all update the view", async ({ page }) => {
  await page.goto(planUrl({ scope: "day", mode: "plan", date: DAY }));

  await page.getByRole("link", { name: "下一天" }).click();
  await expect(page).toHaveURL(/date=2026-11-05/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("11月5日");

  await page.getByRole("link", { name: "上一天" }).click();
  await expect(page).toHaveURL(/date=2026-11-04/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("11月4日");

  await page.getByLabel("跳转到日期").fill(FRIDAY);
  await page.getByRole("button", { name: "跳转" }).click();
  await expect(page).toHaveURL(/date=2026-11-06/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("11月6日");

  await expect(page.getByRole("link", { name: "回到今天" })).toBeVisible();
  await page.getByRole("link", { name: "回到今天" }).click();
  await expect(page).not.toHaveURL(/date=/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("completed and open tasks are distinguishable without relying on colour", async ({
  page,
}, testInfo) => {
  const done = uniqueTitle(testInfo, "done");
  const open = uniqueTitle(testInfo, "open");
  await createPlannedTask(page, { date: DAY, title: done });
  await createPlannedTask(page, { date: DAY, title: open });

  await page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: done }) })
    .getByRole("button", { name: `标记为已完成：${done}` })
    .click();

  // 状态由可访问名称（与 aria-pressed）表达，而不是只靠颜色。
  await expect(page.getByRole("button", { name: `标记为未完成：${done}` })).toBeVisible();
  await expect(page.getByRole("button", { name: `标记为已完成：${open}` })).toBeVisible();
});

test("completing a task updates its row immediately without a reload", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "instant");
  const row = await createPlannedTask(page, { date: DAY, title });
  await row.getByRole("button", { name: `标记为已完成：${title}` }).click();
  await expect(row.getByRole("button", { name: `标记为未完成：${title}` })).toBeVisible();
  await expect(row.getByRole("button", { name: `标记为已完成：${title}` })).toHaveCount(0);
});
