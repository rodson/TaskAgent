import { expect, test } from "@playwright/test";

import {
  composerInput,
  planUrl,
  setPlanFor,
  taskRow,
  uniqueTitle,
  planStorageState,
} from "./helpers";

test.use({ timezoneId: "Asia/Shanghai", storageState: planStorageState });

// 渐进增强：脚本包被拦截时页面永远不会水合，但 <Suspense> 的内联脚本照常执行（同 e2e/no-js.spec.ts）。
// 不能用 javaScriptEnabled: false：完全禁用 JS 时只能看到占位，看不到流式插入的动态内容。
test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "script" ? route.abort() : route.continue(),
  );
});

const DAY = "2026-11-04";
const FRIDAY = "2026-11-06";

test("creates, completes, adjusts the plan and jumps to a date without JavaScript", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "plannojs");
  await page.goto(planUrl({ scope: "day", mode: "plan", date: DAY }));

  await composerInput(page).fill(title);
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(taskRow(page, title)).toBeVisible();

  await page.getByRole("button", { name: `标记为已完成：${title}` }).click();
  await expect(page.getByRole("button", { name: `标记为未完成：${title}` })).toBeVisible();

  // combobox + 保存按钮提交 setTaskPlan；「无计划」后任务从日计划视图消失
  await setPlanFor(page, title, "无计划");
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);

  // <form method="get"> 的日期跳转，无 JS 也可用
  await page.getByLabel("跳转到日期").fill(FRIDAY);
  await page.getByRole("button", { name: "跳转" }).click();
  await expect(page).toHaveURL(/date=2026-11-06/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("11月6日");
});

test("a blank title keeps the typed value without JavaScript", async ({ page }) => {
  await page.goto(planUrl({ scope: "day", mode: "plan", date: DAY }));
  const input = composerInput(page);
  await input.fill("   ");
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "请输入任务标题" })).toBeVisible();
  await expect(input).toHaveValue("   ");
});
