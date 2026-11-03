import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// SC-001：界面中不得用表情或 Unicode 符号字符充当图标，图标只用 <Icon>（src/components/ui/icon.tsx）

/** 表情，以及箭头、技术符号、几何图形、杂项符号、装饰符号、杂项符号与箭头区块；`·` 与 `…` 不在其中（e2e/visual.spec.ts 用同一规则） */
const GLYPH = /[\p{Extended_Pictographic}←-⇿⌀-⏿■-◿☀-➿⬀-⯿]/u;

const SRC = join(process.cwd(), "src");

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(path);
    return entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx") ? [path] : [];
  });
}

/** 去掉注释但保留换行，使行号不变 */
function stripComments(source: string) {
  const blank = (match: string) => match.replace(/[^\n]/g, " ");
  return source.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[^:"'`])\/\/.*$/gm, blank);
}

const files = tsxFiles(SRC).map((path) => ({
  name: relative(process.cwd(), path),
  lines: stripComments(readFileSync(path, "utf8")).split("\n"),
}));

describe("glyph audit", () => {
  it("has no emoji or symbol characters used as icons", () => {
    const hits = files.flatMap(({ name, lines }) =>
      lines.flatMap((line, i) => {
        const match = line.match(GLYPH);
        return match ? [`${name}:${i + 1}: ${match[0]}`] : [];
      }),
    );
    expect(hits).toEqual([]);
  });

  it("does not use a bare # text node as the tag icon", () => {
    const hits = files
      .filter(({ name }) => name.startsWith("src/components/"))
      .flatMap(({ name, lines }) =>
        lines.flatMap((line, i) =>
          /^\s*#\s*(\{|$)/.test(line) || />\s*#\s*[<{]/.test(line) || /[>"]\s*#\s/.test(line)
            ? [`${name}:${i + 1}`]
            : [],
        ),
      );
    expect(hits).toEqual([]);
  });
});
