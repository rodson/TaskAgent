import { expect, test, type Page, type TestInfo } from "@playwright/test";

import {
  composerInput,
  createPlannedTask,
  localInput,
  planUrl,
  taskRow,
  uniqueTitle,
  planStorageState,
} from "./helpers";

// US3（日回顾）+ US4（周回顾）。研究 R10：不用 page.clock 固定服务端时刻；
// 完成时刻由服务端 connection()+Date.now() 记录，E2E 用真实完成的先后顺序验证排序/归集，
// 用「基线 ± 增量」验证统计数字，精确数值与固定时刻由集成测试覆盖。
test.use({ timezoneId: "Asia/Shanghai", storageState: planStorageState });

const PLAN_DAY = "2026-11-04";
// 只用于空状态：没有任何完成时刻会落在这两天。
const EMPTY_DAY = "2027-06-15";
// 用于「计划日 ≠ 完成日」：永远在未来，不会有真实完成记录。
const FUTURE_PLAN_DAY = "2028-03-08";

/** 统计数字「共完成 N 条」 */
const completedTotal = (page: Page) => page.getByText(/共完成 \d+ 条/).first();

async function readTotal(page: Page) {
  const text = await completedTotal(page).textContent();
  const match = text?.match(/共完成 (\d+) 条/);
  expect(match, "应显示「共完成 N 条」统计").not.toBeNull();
  return Number(match![1]);
}

/** 空周可能只显示空状态；有统计数字时断言为 0 */
async function expectEmptyWeekTotal(page: Page) {
  if (await completedTotal(page).count()) expect(await readTotal(page)).toBe(0);
  else await expect(page.getByText(/这一周还没有完成的任务|这一周还没有安排/)).toBeVisible();
}

/** 浏览器本地日历日；tz cookie 与之相同，故完成记录归集到这一天 */
async function localToday(page: Page) {
  return page.evaluate(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
}

function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** day 所在周的周一（周一为一周起点） */
function mondayOf(day: string) {
  return addDays(day, -((new Date(`${day}T00:00:00.000Z`).getUTCDay() + 6) % 7));
}

/**
 * 与三视口、其它用例隔离的一周（周一）：远离真实完成时刻所在的周，
 * 因此该周的「共完成」与「计划完成」两个口径天然不同，可精确断言比例。
 */
const PROJECT_SLOT: Record<string, number> = {
  "desktop-chrome": 0,
  "mobile-chrome": 1,
  "mobile-safari": 2,
};

function isolatedMonday(testInfo: TestInfo, slot: number) {
  // 重试也换一个隔离周，避免上一次失败留下的任务污染「计划完成 x/y」的分母
  const weeks = 400 + (PROJECT_SLOT[testInfo.project.name] ?? 0) * 16 + slot + testInfo.retry * 16;
  return addDays("2026-11-02", weeks * 7);
}

/** 造 4 条归属该周的计划任务，其中 3 条在（更早的）真实时刻完成 */
async function setupPlannedWeek(page: Page, testInfo: TestInfo, slot: number) {
  const monday = isolatedMonday(testInfo, slot);
  const titles = [0, 1, 2, 3].map((i) => uniqueTitle(testInfo, `p${slot}-${i}`));
  for (let i = 0; i < titles.length; i++) {
    const row = await createPlannedTask(page, { date: addDays(monday, i), title: titles[i] });
    if (i < 3) {
      await row.getByRole("button", { name: `标记为已完成：${titles[i]}` }).click();
      // 等服务端确实写入 completed_at 再继续，避免 WebKit 上刷新中的点击被吞掉
      await expect(row.getByRole("button", { name: `标记为未完成：${titles[i]}` })).toBeVisible();
    }
  }
  return { monday, titles };
}

// ---------------------------------------------------------------- US3 日回顾

test("day review lists completions earliest first and shows a matching total", async ({
  page,
}, testInfo) => {
  const first = uniqueTitle(testInfo, "review-a");
  const second = uniqueTitle(testInfo, "review-b");
  await createPlannedTask(page, { date: PLAN_DAY, title: first });
  await createPlannedTask(page, { date: PLAN_DAY, title: second });

  const today = await localToday(page);
  const reviewUrl = planUrl({ scope: "day", mode: "review", date: today });
  await page.goto(reviewUrl);
  const before = await readTotal(page);

  await page.goto(planUrl({ scope: "day", mode: "plan", date: PLAN_DAY }));
  await page.getByRole("button", { name: `标记为已完成：${first}` }).click();
  await expect(page.getByRole("button", { name: `标记为未完成：${first}` })).toBeVisible();
  await page.getByRole("button", { name: `标记为已完成：${second}` }).click();
  await expect(page.getByRole("button", { name: `标记为未完成：${second}` })).toBeVisible();

  await page.goto(reviewUrl);
  await expect(completedTotal(page)).toBeVisible();
  expect(await readTotal(page)).toBe(before + 2);
  await expect(page.getByText(/\d{2}:\d{2} 完成/).first()).toBeVisible();

  const a = await page.getByRole("link", { name: first }).boundingBox();
  const b = await page.getByRole("link", { name: second }).boundingBox();
  expect(a, "先完成的任务应排在前面").not.toBeNull();
  expect(b, "后完成的任务应排在后面").not.toBeNull();
  expect(a!.y).toBeLessThan(b!.y);
});

test("a task only appears in the review of the day it was completed", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "crossday");
  await createPlannedTask(page, { date: FUTURE_PLAN_DAY, title });
  await page.getByRole("button", { name: `标记为已完成：${title}` }).click();
  const today = await localToday(page);

  await page.goto(planUrl({ scope: "day", mode: "review", date: FUTURE_PLAN_DAY }));
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
  await expect(page.getByText("这一天还没有完成的任务")).toBeVisible();

  await page.goto(planUrl({ scope: "day", mode: "review", date: today }));
  await expect(page.getByRole("link", { name: title })).toBeVisible();

  // 计划归属不受完成时刻影响：计划日的日计划视图仍能看到它
  await page.goto(planUrl({ scope: "day", mode: "plan", date: FUTURE_PLAN_DAY }));
  await expect(page.getByRole("link", { name: title })).toBeVisible();
});

test("undoing a completion removes it and recompleting counts it once again", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "undo");
  await createPlannedTask(page, { date: PLAN_DAY, title });
  const today = await localToday(page);
  const reviewUrl = planUrl({ scope: "day", mode: "review", date: today });
  await page.goto(reviewUrl);
  const before = await readTotal(page);

  await page.goto(planUrl({ scope: "day", mode: "plan", date: PLAN_DAY }));
  await page.getByRole("button", { name: `标记为已完成：${title}` }).click();
  await page.goto(reviewUrl);
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  expect(await readTotal(page)).toBe(before + 1);

  await page.getByRole("button", { name: `标记为未完成：${title}` }).click();
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
  expect(await readTotal(page)).toBe(before);

  await page.goto(planUrl({ scope: "day", mode: "plan", date: PLAN_DAY }));
  await page.getByRole("button", { name: `标记为已完成：${title}` }).click();
  await page.goto(reviewUrl);
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  expect(await readTotal(page)).toBe(before + 1);
});

test("a completion deleted to the trash is excluded until restored", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "trash");
  await createPlannedTask(page, { date: PLAN_DAY, title });
  const today = await localToday(page);
  const reviewUrl = planUrl({ scope: "day", mode: "review", date: today });
  await page.goto(reviewUrl);
  const before = await readTotal(page);

  await page.goto(planUrl({ scope: "day", mode: "plan", date: PLAN_DAY }));
  await page.getByRole("button", { name: `标记为已完成：${title}` }).click();
  await page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: title }) })
    .getByRole("button", { name: `更多操作：${title}` })
    .click();
  await page.getByRole("button", { name: "删除", exact: true }).click();

  await page.goto(reviewUrl);
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
  expect(await readTotal(page)).toBe(before);

  await page.goto("/trash");
  await page.getByRole("button", { name: `恢复：${title}` }).click();
  await page.goto(reviewUrl);
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  expect(await readTotal(page)).toBe(before + 1);
});

test("a day without completions shows an empty state and navigation entries", async ({ page }) => {
  await page.goto(planUrl({ scope: "day", mode: "review", date: EMPTY_DAY }));
  await expect(page.getByText("这一天还没有完成的任务")).toBeVisible();
  await expect(page.getByRole("link", { name: "回到今天" })).toBeVisible();
  await expect(page.getByRole("button", { name: "跳转" })).toBeVisible();
});

test("each completed instance of a recurring task is counted separately", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "repeat");
  const today = await localToday(page);
  const reviewUrl = planUrl({ scope: "day", mode: "review", date: today });
  await page.goto(reviewUrl);
  const before = await readTotal(page);

  await page.goto(planUrl({ scope: "day", mode: "plan", date: PLAN_DAY }));
  await composerInput(page).fill(title);
  await page.getByRole("button", { name: "设置截止时间" }).click();
  const due = new Date(Date.now() - 24 * 60 * 60 * 1000);
  due.setHours(9, 0, 0, 0);
  await page.getByLabel("选择具体时间").fill(localInput(due));
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "设置重复" }).click();
  await page.getByRole("radio", { name: "每天" }).check();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(taskRow(page, title)).toBeVisible();

  // 完成第一个实例，重复规则生成第二个实例（计划列按 R7 清空，不在日/周计划视图）
  await page
    .getByRole("button", { name: `标记为已完成：${title}` })
    .first()
    .click();
  await page.goto("/");
  const open = page
    .getByRole("list", { name: "任务" })
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: title }) });
  await expect(open).toHaveCount(1);
  await open.getByRole("button", { name: `标记为已完成：${title}` }).click();

  await page.goto(reviewUrl);
  await expect(page.getByRole("link", { name: title })).toHaveCount(2);
  expect(await readTotal(page)).toBe(before + 2);
});

// ---------------------------------------------------------------- US4 周回顾

test("week review shows the completion total and a seven-day distribution including zeroes", async ({
  page,
}, testInfo) => {
  const titles = [0, 1, 2].map((i) => uniqueTitle(testInfo, `week-${i}`));
  for (const title of titles) await createPlannedTask(page, { date: PLAN_DAY, title });

  const today = await localToday(page);
  const monday = mondayOf(today);
  const reviewUrl = planUrl({ scope: "week", mode: "review", date: monday });
  await page.goto(reviewUrl);
  const before = await readTotal(page);

  await page.goto(planUrl({ scope: "day", mode: "plan", date: PLAN_DAY }));
  for (const title of titles) {
    await page.getByRole("button", { name: `标记为已完成：${title}` }).click();
    await expect(page.getByRole("button", { name: `标记为未完成：${title}` })).toBeVisible();
  }

  await page.goto(reviewUrl);
  await expect(completedTotal(page)).toBeVisible();
  expect(await readTotal(page)).toBe(before + 3);
  for (const title of titles) await expect(page.getByRole("link", { name: title })).toBeVisible();

  await expect(page.getByRole("list", { name: "本周每日完成数" })).toBeVisible();
  const cells = page.getByRole("link", { name: /跳到周.（\d+ 条）/ });
  await expect(cells).toHaveCount(7);
  await expect(page.getByRole("link", { name: /跳到周.（0 条）/ }).first()).toBeVisible();
});

test("the completion total and the planned-completion ratio are labelled separately", async ({
  page,
}, testInfo) => {
  const { monday, titles } = await setupPlannedWeek(page, testInfo, 1);
  await page.goto(planUrl({ scope: "week", mode: "review", date: monday }));

  await expect(completedTotal(page)).toBeVisible();
  await expect(page.getByText(/计划完成 \d+\/\d+ · \d+%/)).toBeVisible();
  // 口径说明可见（文案措辞见 ui-plan.md / FR-017）
  expect(
    await page.getByText(/归属本周|计划任务的完成情况|完成总数|口径|比例/).count(),
  ).toBeGreaterThan(0);

  // 提前完成的 3 条计入「计划完成」，但不计入该周的「共完成」
  await expectEmptyWeekTotal(page);
  for (const title of titles) await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});

test("the planned-completion ratio is shown as 3/4 · 75%", async ({ page }, testInfo) => {
  const { monday } = await setupPlannedWeek(page, testInfo, 2);
  await page.goto(planUrl({ scope: "week", mode: "review", date: monday }));
  await expect(page.getByText(/计划完成 3\/4 · 75%/)).toBeVisible();
});

test("clicking a day in the distribution opens that day's review with consistent data", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "drill");
  await createPlannedTask(page, { date: PLAN_DAY, title });
  const today = await localToday(page);
  const monday = mondayOf(today);
  await page.goto(planUrl({ scope: "day", mode: "plan", date: PLAN_DAY }));
  await page.getByRole("button", { name: `标记为已完成：${title}` }).click();

  await page.goto(planUrl({ scope: "week", mode: "review", date: monday }));
  const weekday = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][
    new Date(`${today}T00:00:00.000Z`).getUTCDay()
  ];
  const cell = page.getByRole("link", { name: new RegExp(`跳到${weekday}（\\d+ 条）`) });
  await expect(cell).toBeVisible();
  const cellText = await cell.textContent();
  const cellCount = Number(cellText!.match(/（(\d+) 条）/)![1]);

  await cell.click();
  await expect(page).toHaveURL(/scope=day&mode=review/);
  await expect(page).toHaveURL(new RegExp(`date=${today}`));
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  expect(await readTotal(page)).toBe(cellCount);
});

test("switching weeks recomputes the total, distribution, list and ratio", async ({
  page,
}, testInfo) => {
  const { monday } = await setupPlannedWeek(page, testInfo, 3);
  await page.goto(planUrl({ scope: "week", mode: "review", date: monday }));
  await expect(page.getByText(/计划完成 3\/4 · 75%/)).toBeVisible();
  await expectEmptyWeekTotal(page);

  await page.getByRole("link", { name: "下一周" }).click();
  const next = addDays(monday, 7);
  await expect(page).toHaveURL(new RegExp(`date=${next}`));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectEmptyWeekTotal(page);
  await expect(page.getByRole("link", { name: /跳到周.（\d+ 条）/ })).toHaveCount(7);
  // plannedTotal=0 时不显示百分比
  await expect(page.getByText(/计划完成 \d+\/\d+ · \d+%/)).toHaveCount(0);

  await page.getByRole("link", { name: "上一周" }).click();
  await expect(page).toHaveURL(new RegExp(`date=${monday}`));
  await expect(page.getByText(/计划完成 3\/4 · 75%/)).toBeVisible();
});
