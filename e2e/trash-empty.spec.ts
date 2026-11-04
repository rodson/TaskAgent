import { expect, test } from "@playwright/test";

// US4：空回收站（specs/002-visual-redesign）。需要先清空回收站，其他用例会删除任务，
// 因此放在 isolated 项目中、等其他项目跑完后单独运行（playwright.config.ts）。

test("an empty trash says so", async ({ page }) => {
  await page.goto("/trash");
  await expect(page.getByRole("heading", { level: 1, name: "回收站" })).toBeVisible();
  const purge = page.getByRole("button", { name: /^彻底删除：/ });
  const empty = page.getByText("回收站是空的");
  // 标题在外壳里，列表却在 Suspense 内异步加载：先等列表或空状态出现，
  // 否则骨架屏会被当成空回收站，跳过下面的清空循环。
  await expect(purge.first().or(empty)).toBeVisible();
  while (!(await empty.isVisible())) {
    const before = await purge.count();
    await purge.first().click();
    await page.getByRole("button", { name: "确认彻底删除" }).click();
    await expect(page.getByRole("button", { name: "确认彻底删除" })).toHaveCount(0);
    // 等删除后的列表刷新完成，再判断是否已清空
    await expect(purge).toHaveCount(before - 1);
  }
  await expect(empty).toBeVisible();
  await expect(page.getByText("删除的任务会在这里保留 30 天")).toBeVisible();
});
