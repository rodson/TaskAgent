import { expect, test } from "@playwright/test";

// 全部任务页的“全部 / 今天 / 本周”快捷筛选：URL 状态与现有筛选组合

const quickFilters = (page: import("@playwright/test").Page) =>
  page.getByRole("group", { name: "按截止时间快捷筛选" });

test("switches the due range while keeping other filters", async ({ page }) => {
  await page.goto("/?priority=high&q=milk");
  const filters = quickFilters(page);

  await expect(filters.getByRole("link", { name: "全部", exact: true })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await filters.getByRole("link", { name: "今天", exact: true }).click();
  await expect(page).toHaveURL(/due=today/);

  let url = new URL(page.url());
  expect(url.searchParams.get("due")).toBe("today");
  expect(url.searchParams.get("priority")).toBe("high");
  expect(url.searchParams.get("q")).toBe("milk");
  await expect(filters.getByRole("link", { name: "今天", exact: true })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(page.getByRole("button", { name: "筛选（2）" })).toBeVisible();
  await expect(
    page.getByRole("list", { name: "已生效的筛选条件" }).getByRole("link", {
      name: "移除筛选：今天到期",
    }),
  ).toBeVisible();

  await filters.getByRole("link", { name: "本周", exact: true }).click();
  await expect(page).toHaveURL(/due=week/);
  url = new URL(page.url());
  expect(url.searchParams.get("due")).toBe("week");
  expect(url.searchParams.get("priority")).toBe("high");
  expect(url.searchParams.get("q")).toBe("milk");
  await expect(filters.getByRole("link", { name: "本周", exact: true })).toHaveAttribute(
    "aria-current",
    "true",
  );

  await filters.getByRole("link", { name: "全部", exact: true }).click();
  await expect(page).not.toHaveURL(/due=/);
  url = new URL(page.url());
  expect(url.searchParams.has("due")).toBe(false);
  expect(url.searchParams.get("priority")).toBe("high");
  expect(url.searchParams.get("q")).toBe("milk");
});

test("removes only the due range from active filters", async ({ page }) => {
  await page.goto("/?due=week&priority=low");
  const active = page.getByRole("list", { name: "已生效的筛选条件" });

  await expect(active.getByRole("link", { name: "移除筛选：本周到期" })).toBeVisible();
  await active.getByRole("link", { name: "移除筛选：本周到期" }).click();
  await expect(page).not.toHaveURL(/due=/);

  const url = new URL(page.url());
  expect(url.searchParams.has("due")).toBe(false);
  expect(url.searchParams.get("priority")).toBe("low");
  await expect(quickFilters(page).getByRole("link", { name: "全部", exact: true })).toHaveAttribute(
    "aria-current",
    "true",
  );
});
