import { expect, test } from "@playwright/test";

import { composerInput, createTask, taskRow, uniqueTitle } from "./helpers";

// 断网（FR-035、research R10）

test("blocks submits while offline and keeps the input", async ({ context, page }, testInfo) => {
  const title = uniqueTitle(testInfo, "offline");
  await page.goto("/");
  await expect(composerInput(page)).toBeVisible();
  // 开发服务器偶尔会在页面加载后触发整页刷新；等页面完全空闲再断网，避免刷新时恰好离线
  await page.waitForLoadState("networkidle");

  await context.setOffline(true);
  await expect(
    page.getByRole("alert").filter({ hasText: "网络不可用，修改不会被保存" }),
  ).toBeVisible();
  await composerInput(page).fill(title);
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "网络不可用，未保存" })).toBeVisible();
  await expect(composerInput(page)).toHaveValue(title);

  await context.setOffline(false);
  await expect(page.getByText("网络不可用，修改不会被保存")).toBeHidden();
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(taskRow(page, title)).toBeVisible();
});

test("restores the composer input after a request fails mid-flight", async ({ page }, testInfo) => {
  const title = uniqueTitle(testInfo, "midflight");
  await page.goto("/");
  await expect(composerInput(page)).toBeVisible();

  // 只让下一次提交在网络层失败（请求途中断网）
  let failed = false;
  await page.route("**/*", (route) => {
    if (!failed && route.request().method() === "POST") {
      failed = true;
      return route.abort("internetdisconnected");
    }
    return route.continue();
  });

  await composerInput(page).fill(title);
  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "保存失败，请检查网络后重试" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "重试" }).click();

  // 草稿填回，未自动重新提交
  await expect(composerInput(page)).toHaveValue(title);
  await expect(page.getByRole("status").filter({ hasText: "已恢复未保存的修改" })).toBeVisible();
  await expect(taskRow(page, title)).toHaveCount(0);

  await page.getByRole("button", { name: "添加任务" }).click();
  await expect(taskRow(page, title)).toHaveCount(1);
});

test("restores edits on the detail page after a request fails mid-flight", async ({
  page,
}, testInfo) => {
  const title = uniqueTitle(testInfo, "detail-flight");
  await page.goto("/");
  await createTask(page, title);
  await page.getByRole("link", { name: title }).click();
  const titleInput = page.getByRole("textbox", { name: "标题", exact: true });
  await expect(titleInput).toHaveValue(title);

  let failed = false;
  await page.route("**/*", (route) => {
    if (!failed && route.request().method() === "POST") {
      failed = true;
      return route.abort("internetdisconnected");
    }
    return route.continue();
  });

  await titleInput.fill(`${title}-改`);
  await page.getByRole("button", { name: "保存" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "保存失败，请检查网络后重试" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "重试" }).click();

  await expect(page.getByRole("textbox", { name: "标题", exact: true })).toHaveValue(`${title}-改`);
  await expect(page.getByRole("status").filter({ hasText: "已恢复未保存的修改" })).toBeVisible();
});
