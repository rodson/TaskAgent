import { expect, test } from "@playwright/test";

// US4：空回收站（specs/002-visual-redesign）。需要先清空回收站，其他用例会并发删除任务，
// 因此放在 isolated 项目中、等其他项目跑完后单独运行（playwright.config.ts）。

test("an empty trash says so", async ({ page }) => {
  await page.goto("/trash");
  await expect(page.getByRole("heading", { level: 1, name: "回收站" })).toBeVisible();
  const purge = page.getByRole("button", { name: /^彻底删除：/ });
  while ((await purge.count()) > 0) {
    await purge.first().click();
    await page.getByRole("button", { name: "确认彻底删除" }).click();
    await expect(page.getByRole("button", { name: "确认彻底删除" })).toHaveCount(0);
  }
  await expect(page.getByText("回收站是空的")).toBeVisible();
  await expect(page.getByText("删除的任务会在这里保留 30 天")).toBeVisible();
});
