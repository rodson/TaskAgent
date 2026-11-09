import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { createTaskWith, taskRow, uniqueTitle } from "./helpers";

// US1：统一的图标与视觉语言（specs/002-visual-redesign）。SC-001 渲染文本中没有字符图标；SC-005 浅色/深色下无严重可访问性问题。

/** 与 src/components/glyph-audit.test.ts 相同：表情与箭头、技术符号、几何图形、杂项符号、装饰符号区块 */
const GLYPH =
  "[\\p{Extended_Pictographic}\\u2190-\\u21FF\\u2300-\\u23FF\\u25A0-\\u25FF\\u2600-\\u27BF\\u2B00-\\u2BFF]";

async function pagesToVisit(page: Page, testInfo: TestInfo) {
  const title = uniqueTitle(testInfo, "visual");
  await page.goto("/");
  await createTaskWith(page, title, { priority: "高", tags: ["工作"] });
  const href = await taskRow(page, title).getByRole("link", { name: title }).getAttribute("href");
  return [
    "/",
    "/?status=overdue",
    "/?due=today",
    "/?due=week",
    href!,
    "/trash",
    "/manage",
    "/plan?scope=day&mode=plan&date=2026-11-04",
    "/plan?scope=week&mode=review&date=2026-11-02",
  ];
}

/** 页面中可见文本节点里出现的字符图标 */
function findGlyphs(page: Page) {
  return page.evaluate((pattern) => {
    const glyph = new RegExp(pattern, "u");
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const hits: string[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest("script, style, template")) continue;
      if (parent.getClientRects().length === 0) continue;
      const match = node.textContent?.match(glyph);
      if (match) hits.push(`${match[0]} in “${node.textContent!.trim().slice(0, 40)}”`);
    }
    return hits;
  }, GLYPH);
}

test("no page renders emoji or symbol characters as icons", async ({ page }, testInfo) => {
  for (const path of await pagesToVisit(page, testInfo)) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await findGlyphs(page), path).toEqual([]);
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`pages have no serious accessibility violations (${colorScheme})`, async ({
    page,
  }, testInfo) => {
    // pagesToVisit 返回的每个页面各跑一次 axe（含 /plan 的日计划与周回顾）
    test.slow();
    const paths = await pagesToVisit(page, testInfo);
    await page.emulateMedia({ colorScheme });
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      const serious = violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
      expect(serious, path).toEqual([]);
    }
  });
}
