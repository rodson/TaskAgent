import { expect, test } from "@playwright/test";

import {
  composerInput,
  createTask,
  expectNoHorizontalOverflow,
  taskRow,
  uniqueTitle,
} from "./helpers";

// 原有 3 个用例（创建→完成→删除、空白标题、小屏无横向滚动）保留语义，仅更新选择器（宪章 III）

test("create, complete and delete a task", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo);
  await page.goto("/");

  const row = await createTask(page, title);

  await row.getByRole("button", { name: `标记为已完成：${title}` }).click();
  const completedGroup = page.locator("details", { hasText: /已完成（\d+）/ });
  await completedGroup.locator("summary").click();
  const doneRow = completedGroup.getByRole("listitem").filter({ hasText: title });
  await expect(doneRow.getByRole("button", { name: `标记为未完成：${title}` })).toBeVisible();

  await doneRow.getByRole("button", { name: `更多操作：${title}` }).click();
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
});

test("rejects a blank title", async ({ page }) => {
  await page.goto("/");
  const input = composerInput(page);
  await input.fill("   ");
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "请输入任务标题" })).toBeVisible();
  await expect(input).toHaveValue("   ");
});

test("has no horizontal overflow on small screens", async ({ page }) => {
  await page.goto("/");
  await expectNoHorizontalOverflow(page);
});

test("edits the title and notes on the detail page", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "edit");
  await page.goto("/");
  await createTask(page, title);

  await page.getByRole("link", { name: title }).click();
  await page.getByRole("textbox", { name: "标题", exact: true }).fill(`${title}-新`);
  await page.getByRole("textbox", { name: "备注", exact: true }).fill("补充备注");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();

  await page.goto("/");
  await expect(taskRow(page, `${title}-新`)).toBeVisible();
});

test("completing moves the task into the collapsed group and undo brings it back", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "done");
  await page.goto("/");
  const row = await createTask(page, title);

  await row.getByRole("button", { name: `标记为已完成：${title}` }).click();
  const completedGroup = page.locator("details", { hasText: /已完成（\d+）/ });
  // 默认折叠
  await expect(completedGroup).not.toHaveAttribute("open", "");
  await expect(completedGroup.getByRole("link", { name: title })).toBeHidden();

  await completedGroup.locator("summary").click();
  await completedGroup.getByRole("button", { name: `标记为未完成：${title}` }).click();
  await expect(
    taskRow(page, title).getByRole("button", { name: `标记为已完成：${title}` }),
  ).toBeVisible();
});

test("delete shows an undo toast", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "undo");
  await page.goto("/");
  const row = await createTask(page, title);

  await row.getByRole("button", { name: `更多操作：${title}` }).click();
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await expect(taskRow(page, title)).toHaveCount(0);

  const toast = page.getByRole("status").filter({ hasText: `已删除「${title}」` });
  await toast.getByRole("button", { name: "撤销" }).click();
  await expect(taskRow(page, title)).toBeVisible();
});

test("restores from the trash and purges with confirmation", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "trash");
  await page.goto("/");
  const row = await createTask(page, title);
  await row.getByRole("button", { name: `更多操作：${title}` }).click();
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await expect(taskRow(page, title)).toHaveCount(0);

  await page.goto("/trash");
  const trashed = page.getByRole("listitem").filter({ hasText: title });
  await expect(trashed).toContainText("30 天后彻底删除");
  await trashed.getByRole("button", { name: `恢复：${title}` }).click();
  await expect(trashed).toHaveCount(0);

  await page.goto("/");
  await taskRow(page, title)
    .getByRole("button", { name: `更多操作：${title}` })
    .click();
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await expect(taskRow(page, title)).toHaveCount(0);

  await page.goto("/trash");
  await trashed.getByRole("button", { name: `彻底删除：${title}` }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("彻底删除后无法恢复");
  await confirm.getByRole("button", { name: "确认彻底删除" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
});
