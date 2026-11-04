import { expect, test } from "@playwright/test";

import {
  composerInput,
  createPlannedTask,
  expectNoHorizontalOverflow,
  planUrl,
  setComposerDue,
  setPlanFor,
  taskRow,
  uniqueTitle,
  planStorageState,
} from "./helpers";

// US2：按周制定任务（quickstart「US2」1–7 步）。显式 date= 归一到周一。
test.use({ timezoneId: "Asia/Shanghai", storageState: planStorageState });

const MONDAY = "2026-11-02";
const WEDNESDAY = "2026-11-04";
const NEXT_MONDAY = "2026-11-09";

const DAY_HEADINGS = [
  "周一 11月2日",
  "周二 11月3日",
  "周三 11月4日",
  "周四 11月5日",
  "周五 11月6日",
  "周六 11月7日",
  "周日 11月8日",
];

const distributionLinks = (page: import("@playwright/test").Page) =>
  page.getByRole("link", { name: /跳到周.（\d+ 条）/ });

test("the week view shows the full range and all seven days, including empty ones", async ({
  page,
}) => {
  await page.goto(planUrl({ scope: "week", mode: "plan", date: MONDAY }));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("2026年11月2日 - 11月8日");
  for (const label of DAY_HEADINGS)
    await expect(page.getByRole("heading", { name: new RegExp(label) })).toBeVisible();
  // 0 条任务的日子显示空状态，而不是被省略（FR-010）
  await expect(page.getByText("没有任务").first()).toBeVisible();
  await expect(page.getByRole("list", { name: "本周每日任务数" })).toBeVisible();
  await expect(distributionLinks(page)).toHaveCount(7);
});

test("a task created for Wednesday also appears in that day's plan view", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "wed");
  await createPlannedTask(page, { date: WEDNESDAY, title });

  await page.goto(planUrl({ scope: "week", mode: "plan", date: MONDAY }));
  await expect(
    page.getByRole("list", { name: "11月4日的任务" }).getByRole("link", { name: title }),
  ).toBeVisible();

  await page.goto(planUrl({ scope: "day", mode: "plan", date: WEDNESDAY }));
  await expect(page.getByRole("link", { name: title })).toBeVisible();
});

test("an unscheduled task only appears in the 待安排 group, never on a day", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "unscheduled");
  await createPlannedTask(page, { date: WEDNESDAY, title });
  await setPlanFor(page, title, "本周待安排");

  await page.goto(planUrl({ scope: "week", mode: "plan", date: MONDAY }));
  await expect(page.getByRole("heading", { name: /待安排（\d+）/ })).toBeVisible();
  await expect(
    page.getByRole("list", { name: "待安排的任务" }).getByRole("link", { name: title }),
  ).toBeVisible();
  await expect(
    page.getByRole("list", { name: "11月4日的任务" }).getByRole("link", { name: title }),
  ).toHaveCount(0);

  await page.goto(planUrl({ scope: "day", mode: "plan", date: WEDNESDAY }));
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});

test("a task can be moved from 待安排 to a day and back", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "move");
  await createPlannedTask(page, { date: WEDNESDAY, title });
  await setPlanFor(page, title, "本周待安排");

  await page.goto(planUrl({ scope: "week", mode: "plan", date: MONDAY }));
  const unscheduled = page.getByRole("list", { name: "待安排的任务" });
  const friday = page.getByRole("list", { name: "11月6日的任务" });
  await expect(unscheduled.getByRole("link", { name: title })).toBeVisible();

  await setPlanFor(page, title, "周五 11月6日");
  await expect(friday.getByRole("link", { name: title })).toBeVisible();
  await expect(unscheduled.getByRole("link", { name: title })).toHaveCount(0);

  await setPlanFor(page, title, "本周待安排");
  await expect(unscheduled.getByRole("link", { name: title })).toBeVisible();
  await expect(friday.getByRole("link", { name: title })).toHaveCount(0);
});

test("moving a task to next week keeps its due date and tag", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "nextweek");
  await page.goto(planUrl({ scope: "day", mode: "plan", date: WEDNESDAY }));
  await composerInput(page).fill(title);
  await setComposerDue(page, "明天下午3点");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "选择标签" }).click();
  await page.getByRole("checkbox", { name: "工作", exact: true }).check();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(taskRow(page, title)).toBeVisible();

  const href = await page.getByRole("link", { name: title }).getAttribute("href");
  await page.goto(href!);
  // 带具体时刻的截止时间预填在 datetime-local「选择具体时间」
  const dueValue = await page.getByLabel("选择具体时间").inputValue();
  expect(dueValue).not.toBe("");

  // 改到下周周一：combobox 需提供当前周之外的日期选项（FR-009）。
  await page.goto(planUrl({ scope: "week", mode: "plan", date: MONDAY }));
  await setPlanFor(page, title, /11月9日/);
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);

  await page.goto(planUrl({ scope: "week", mode: "plan", date: NEXT_MONDAY }));
  const row = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: title }) });
  await expect(
    page.getByRole("list", { name: "11月9日的任务" }).getByRole("link", { name: title }),
  ).toBeVisible();
  await expect(row).toContainText("工作");

  await page.goto(href!);
  await expect(page.getByLabel("选择具体时间")).toHaveValue(dueValue);
});

test("switching weeks does not carry unscheduled tasks over", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "stay");
  await createPlannedTask(page, { date: WEDNESDAY, title });
  await setPlanFor(page, title, "本周待安排");

  await page.goto(planUrl({ scope: "week", mode: "plan", date: MONDAY }));
  const unscheduled = page.getByRole("list", { name: "待安排的任务" });
  await expect(unscheduled.getByRole("link", { name: title })).toBeVisible();

  await page.getByRole("link", { name: "下一周" }).click();
  await expect(page).toHaveURL(/date=2026-11-09/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("11月9日");
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);

  await page.getByRole("link", { name: "上一周" }).click();
  await expect(page).toHaveURL(/date=2026-11-02/);
  await expect(unscheduled.getByRole("link", { name: title })).toBeVisible();
});

test("at 360px the seven days stack vertically without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(planUrl({ scope: "week", mode: "plan", date: MONDAY }));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const tops: number[] = [];
  for (const label of DAY_HEADINGS) {
    const heading = page.getByRole("heading", { name: new RegExp(label) }).first();
    await expect(heading).toBeVisible();
    const box = await heading.boundingBox();
    expect(box, label).not.toBeNull();
    tops.push(box!.y);
  }
  for (let i = 1; i < tops.length; i++)
    expect(tops[i], `第 ${i + 1} 个日期分组应纵向堆叠在上一组之后`).toBeGreaterThanOrEqual(
      tops[i - 1],
    );

  await expect(page.getByRole("list", { name: "本周每日任务数" })).toBeVisible();
  await expect(distributionLinks(page)).toHaveCount(7);
  await expectNoHorizontalOverflow(page);
});
