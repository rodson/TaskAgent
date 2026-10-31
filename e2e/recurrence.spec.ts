import { expect, test, type Page } from "@playwright/test";

import { composerInput, localInput, taskRow, uniqueTitle } from "./helpers";

// US4：重复任务（quickstart「US4」1–4 步）
test.use({ timezoneId: "Asia/Shanghai" });

/** 新建一个每天重复、截止于昨天 09:00 的任务（已延期） */
async function createDailyOverdue(page: Page, title: string) {
  await page.goto("/");
  await composerInput(page).fill(title);
  await page.getByRole("button", { name: "设置截止时间" }).click();
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  yesterday.setHours(9, 0, 0, 0);
  await page.getByLabel("选择具体时间").fill(localInput(yesterday));
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "设置重复" }).click();
  await page.getByRole("radio", { name: "每天" }).check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "清除重复" })).toBeVisible();
  await page.getByRole("button", { name: "添加任务" }).click();
  const row = taskRow(page, title);
  await expect(row).toContainText("已延期");
  await expect(row.getByRole("img", { name: "重复任务" })).toBeVisible();
  return row;
}

test("completing an overdue daily task schedules exactly one next instance", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "water");
  const row = await createDailyOverdue(page, title);

  await row.getByRole("button", { name: `标记为已完成：${title}` }).click();
  // 新实例：明天、与完成时刻相同的钟点，不再延期；只存在一条未完成实例
  const open = page
    .getByRole("list", { name: "任务" })
    .getByRole("listitem")
    .filter({
      has: page.getByRole("link", { name: title }),
    });
  await expect(open).toHaveCount(1);
  await expect(open).toContainText("明天");
  await expect(open).not.toContainText("已延期");
});

test("asks for the scope when editing the due date and when deleting", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "weekly");
  await createDailyOverdue(page, title);

  await page.getByRole("link", { name: title }).click();
  await page
    .getByRole("textbox", { name: "截止时间（如：3天后、明天下午3点）" })
    .fill("明天下午3点");
  await page.getByRole("button", { name: "保存" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm.getByRole("button", { name: "仅本次" })).toBeVisible();
  await confirm.getByRole("button", { name: "本次及以后" }).click();
  await expect(page.getByRole("status").filter({ hasText: "已保存" })).toBeVisible();

  // 删除 → 选择“停止重复”，之后不再生成实例
  await page.getByRole("button", { name: "删除", exact: true }).click();
  const deleteConfirm = page.getByRole("alertdialog");
  await expect(deleteConfirm.getByRole("button", { name: "仅删除本次" })).toBeVisible();
  await deleteConfirm.getByRole("button", { name: "停止重复" }).click();
  await expect(page).toHaveURL(/\?undo=/);
  await expect(taskRow(page, title)).toHaveCount(0);
});
