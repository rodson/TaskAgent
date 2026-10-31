import { expect, test, type Page } from "@playwright/test";

import { createTask, taskRow, uniqueTitle } from "./helpers";

// US5：子任务与进度（quickstart「US5」1–4 步）

async function addSubtasks(page: Page, titles: string[]) {
  for (const title of titles) {
    await page.getByRole("textbox", { name: "子任务标题", exact: true }).fill(title);
    await page.getByRole("button", { name: "添加子任务" }).click();
    await expect(page.getByRole("textbox", { name: `子任务标题：${title}` })).toBeVisible();
  }
}

test("tracks progress, reorders and completes subtasks with the parent", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "party");
  await page.goto("/");
  await createTask(page, title);
  await page.getByRole("link", { name: title }).click();

  await addSubtasks(page, ["订场地", "发邀请", "准备节目", "买饮料"]);
  await page.getByRole("button", { name: "标记子任务为已完成：订场地" }).click();
  await expect(page.getByRole("heading", { name: /子任务/ })).toContainText("1/4 · 25%");

  await page.goto("/");
  await expect(taskRow(page, title)).toContainText("1/4 · 25%");
  await page.getByRole("link", { name: title }).click();

  // 上移 / 下移，删除一个 → 进度立即更新
  await page.getByRole("button", { name: "上移：发邀请" }).click();
  await expect(page.getByRole("textbox", { name: /^子任务标题：/ }).first()).toHaveValue("发邀请");
  await expect(page.getByRole("button", { name: "上移：发邀请" })).toBeDisabled();
  await page.getByRole("button", { name: "删除子任务：买饮料" }).click();
  await expect(page.getByRole("heading", { name: /子任务/ })).toContainText("1/3 · 33%");

  // 还有未完成的子任务时完成父任务 → 确认后全部完成
  await page.getByRole("button", { name: "标记为已完成" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("还有 2 个子任务未完成");
  await confirm.getByRole("button", { name: "全部完成" }).click();
  await expect(page.getByRole("button", { name: "标记为未完成" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /子任务/ })).toContainText("3/3 · 100%");
});

test("suggests completing the parent when all subtasks are done", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "all-done");
  await page.goto("/");
  await createTask(page, title);
  await page.getByRole("link", { name: title }).click();
  await addSubtasks(page, ["唯一的子任务"]);
  await page.getByRole("button", { name: "标记子任务为已完成：唯一的子任务" }).click();
  await expect(page.getByText("所有子任务已完成，可以完成此任务。")).toBeVisible();
  // 不自动完成父任务
  await expect(page.getByRole("button", { name: "标记为已完成" })).toBeVisible();
});
