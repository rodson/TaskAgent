import { expect, test } from "@playwright/test";

test("create, complete and delete a task", async ({ page }, testInfo) => {
  const title = `e2e-${testInfo.project.name}-${Date.now()}`;
  await page.goto("/");

  await page.getByPlaceholder("添加新任务…").fill(title);
  await page.getByRole("button", { name: "添加", exact: true }).click();

  const item = page.getByRole("listitem").filter({ hasText: title });
  await expect(item).toBeVisible();

  await item.getByRole("button", { name: `标记为已完成：${title}` }).click();
  await expect(item.getByRole("button", { name: `标记为未完成：${title}` })).toBeVisible();

  await item.getByRole("button", { name: `删除：${title}` }).click();
  await expect(item).toHaveCount(0);
});

test("rejects a blank title", async ({ page }) => {
  await page.goto("/");
  const input = page.getByPlaceholder("添加新任务…");
  await input.fill("   ");
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.locator("#title-error")).toHaveText("请输入任务标题");
  await expect(input).toHaveValue("   ");
});

test("has no horizontal overflow on small screens", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});
