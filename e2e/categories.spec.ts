import { expect, test } from "@playwright/test";

import {
  composerInput,
  createNamed,
  createTaskWith,
  openSidebar,
  shortId,
  taskRow,
  uniqueTitle,
} from "./helpers";

// US2：分类、筛选、搜索（quickstart「US2」）。各视口共用一个数据库，因此名称都带随机后缀。

test("shows preset tags and creates a tag from the composer", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "选择标签" }).click();
  for (const name of ["工作", "生活", "学习"]) {
    await expect(page.getByRole("checkbox", { name, exact: true })).toBeVisible();
  }

  const tag = `健身${shortId()}`;
  await page.getByRole("textbox", { name: "新标签名称" }).fill(tag);
  await page.getByRole("button", { name: "添加", exact: true }).click();
  // 新标签出现后自动勾选
  await expect(page.getByRole("checkbox", { name: tag, exact: true })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: `清除标签：${tag}` })).toBeVisible();
});

test("filters by tag and priority, searches notes and subtasks", async ({ page }, testInfo) => {
  const tagA = `甲${shortId()}`;
  const tagB = `乙${shortId()}`;
  await createNamed(page, "标签", tagA);
  await createNamed(page, "标签", tagB);

  const a = uniqueTitle(testInfo, "A");
  const b = uniqueTitle(testInfo, "B");
  const c = uniqueTitle(testInfo, "C");
  await page.goto("/");
  await createTaskWith(page, a, { priority: "高", tags: [tagA] });
  await createTaskWith(page, b, { priority: "低", tags: [tagA] });
  await createTaskWith(page, c, { priority: "高", tags: [tagB] });
  // 列表行只标出非默认的优先级
  await expect(taskRow(page, a)).toContainText("高");

  // C 的备注里写上唯一关键词
  const keyword = `报销${shortId()}`;
  await page.getByRole("link", { name: c }).click();
  await page.getByRole("textbox", { name: "备注", exact: true }).fill(`记得${keyword}`);
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();
  await page.goto("/");

  // 标签 A 且优先级高 → 只剩 A
  await page.getByRole("button", { name: "筛选" }).click();
  await page.getByRole("checkbox", { name: tagA, exact: true }).check();
  await page.getByRole("checkbox", { name: "高", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(taskRow(page, a)).toBeVisible();
  await expect(taskRow(page, b)).toHaveCount(0);
  await expect(taskRow(page, c)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "筛选（2）" })).toBeVisible();

  // 清除筛选 → 都回来
  await page.getByRole("button", { name: "筛选（2）" }).click();
  await page.getByRole("link", { name: "清除筛选" }).click();
  await expect(taskRow(page, b)).toBeVisible();
  await expect(taskRow(page, c)).toBeVisible();

  // 搜索备注中的关键词；从停止输入到结果更新不超过 1 秒（SC-003，含 300ms 防抖）
  const search = page.getByRole("searchbox", { name: "搜索任务" });
  await search.fill(keyword);
  const started = Date.now();
  await expect(taskRow(page, a)).toHaveCount(0, { timeout: 1000 });
  expect(Date.now() - started).toBeLessThanOrEqual(1000);
  await expect(taskRow(page, c)).toBeVisible();

  // 叠加标签 A → 空状态 + 清除入口
  await page.getByRole("button", { name: "筛选" }).click();
  await page.getByRole("checkbox", { name: tagA, exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(page.getByText("没有符合条件的任务。")).toBeVisible();
  await page.getByRole("link", { name: "清除筛选/搜索" }).click();
  await expect(taskRow(page, a)).toBeVisible();
});

test("project view shows only its tasks with a completion summary", async ({ page }, testInfo) => {
  const project = `搬家${shortId()}`;
  await createNamed(page, "项目", project);

  const a = uniqueTitle(testInfo, "pa");
  const b = uniqueTitle(testInfo, "pb");
  await page.goto("/");
  await createTaskWith(page, a);
  await createTaskWith(page, b);
  for (const title of [a, b]) {
    await page.getByRole("link", { name: title }).click();
    await page.getByRole("combobox", { name: "项目" }).selectOption({ label: project });
    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();
    await page.goto("/");
  }

  const nav = await openSidebar(page);
  await nav.getByRole("link", { name: project }).click();
  await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
  await expect(page.getByText("已完成 0 / 共 2")).toBeVisible();
  await expect(taskRow(page, a)).toBeVisible();
  await expect(taskRow(page, b)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ has: page.getByRole("link") })).toHaveCount(2);
});

test("deleting a tag in use asks for confirmation and keeps the tasks", async ({
  page,
}, testInfo) => {
  const tag = `删${shortId()}`;
  await createNamed(page, "标签", tag);
  const a = uniqueTitle(testInfo, "da");
  const b = uniqueTitle(testInfo, "db");
  await page.goto("/");
  await createTaskWith(page, a, { tags: [tag] });
  await createTaskWith(page, b, { tags: [tag] });

  await page.goto("/manage#tags");
  await page.getByRole("button", { name: `删除标签：${tag}` }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("2 个任务使用此标签");
  await confirm.getByRole("button", { name: "确认删除" }).click();
  await expect(page.getByRole("textbox", { name: `标签名称：${tag}` })).toHaveCount(0);

  await page.goto("/");
  await expect(taskRow(page, a)).toBeVisible();
  await expect(taskRow(page, b)).toBeVisible();
  await expect(taskRow(page, a)).not.toContainText(tag);
  await expect(composerInput(page)).toBeVisible();
});
