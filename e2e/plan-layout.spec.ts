import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import {
  composerInput,
  createPlannedTask,
  expectMinTouchTarget,
  expectNoHorizontalOverflow,
  planUrl,
  taskRow,
  uniqueTitle,
  planStorageState,
} from "./helpers";

test.use({ timezoneId: "Asia/Shanghai", storageState: planStorageState });

// /plan 四个视图：360px 无横向滚动、输入 ≥16px、可点击 ≥44×44、纯键盘主流程、浅/深色 axe。
const DAY = "2026-11-04";
const MONDAY = "2026-11-02";

const PLAN_VIEWS = [
  planUrl({ scope: "day", mode: "plan", date: DAY }),
  planUrl({ scope: "week", mode: "plan", date: MONDAY }),
  planUrl({ scope: "day", mode: "review", date: DAY }),
  planUrl({ scope: "week", mode: "review", date: MONDAY }),
];

const NAV_LINKS = [
  "计划",
  "回顾",
  "按天查看",
  "按周查看",
  "上一天",
  "下一天",
  "上一周",
  "下一周",
  "回到今天",
  "回到本周",
];

test("all four plan views fit 360px without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  for (const path of PLAN_VIEWS) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const composer = composerInput(page);
    if (await composer.count()) {
      const size = await composer.evaluate((el) =>
        Number.parseFloat(getComputedStyle(el).fontSize),
      );
      expect(size, `${path} 的输入框字号应 ≥16px`).toBeGreaterThanOrEqual(16);
    }
  }
});

test("clickable controls on the plan views are at least 44×44px", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const title = uniqueTitle(testInfo, "plantouch");
  await createPlannedTask(page, { date: DAY, title });

  for (const path of PLAN_VIEWS) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectMinTouchTarget(page.getByRole("banner").getByRole("button"));
    await expectMinTouchTarget(page.getByRole("banner").getByRole("link"));
    await expectMinTouchTarget(page.getByRole("button", { name: "跳转" }));
    await expectMinTouchTarget(page.getByRole("button", { name: "添加任务" }));
    await expectMinTouchTarget(page.getByRole("link", { name: /跳到周.（\d+ 条）/ }));
    for (const name of NAV_LINKS) {
      const link = page.getByRole("link", { name, exact: true });
      if (await link.count()) await expectMinTouchTarget(link);
    }
  }

  await page.goto(planUrl({ scope: "day", mode: "plan", date: DAY }));
  const row = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: title }) });
  await expectMinTouchTarget(row.getByRole("button"));
  await expectMinTouchTarget(page.getByRole("combobox", { name: `计划归属：${title}` }));
  await expectMinTouchTarget(page.getByRole("button", { name: `保存计划：${title}` }));
});

test("the main plan flow works with the keyboard only", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "plankbd");
  await page.goto(planUrl({ scope: "day", mode: "plan", date: DAY }));

  // 新建：聚焦输入框，回车提交
  await composerInput(page).focus();
  await page.keyboard.type(title);
  await page.keyboard.press("Enter");
  await expect(taskRow(page, title)).toBeVisible();

  // 完成：聚焦复选按钮，空格键
  await page.getByRole("button", { name: `标记为已完成：${title}` }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: `标记为未完成：${title}` })).toBeVisible();

  // 视图切换：回车，保持 date
  await page.getByRole("link", { name: "回顾", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/mode=review/);
  await expect(page).toHaveURL(/date=2026-11-04/);

  // 日期导航：回车切到下一天
  await page.getByRole("link", { name: "下一天" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/date=2026-11-05/);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`plan views have no serious accessibility violations (${colorScheme})`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    for (const path of PLAN_VIEWS) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      const serious = violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
      expect(serious, path).toEqual([]);
    }
  });
}
