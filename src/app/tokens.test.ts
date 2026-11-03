import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 设计 token 的对比度门槛（FR-006、SC-005；specs/002-visual-redesign/data-model.md §1）

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

/** 取出第一个 `:root { … }` 块（浅色）与 prefers-color-scheme: dark 中的 `:root { … }` 块（深色） */
function block(source: string, from: number) {
  const start = source.indexOf(":root", from);
  const open = source.indexOf("{", start);
  return source.slice(open + 1, source.indexOf("}", open));
}

function hexVars(body: string) {
  const vars = new Map<string, string>();
  for (const [, name, hex] of body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)) {
    vars.set(name, hex.toLowerCase());
  }
  return vars;
}

const themes = {
  light: hexVars(block(css, 0)),
  dark: hexVars(block(css, css.indexOf("prefers-color-scheme: dark"))),
};

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const PAIRS: [fg: string, bgs: string[], min: number][] = [
  ["foreground", ["background", "sidebar", "surface"], 4.5],
  ["muted", ["background", "sidebar", "surface"], 4.5],
  ["border-strong", ["background", "surface"], 3],
  ["danger", ["background", "surface"], 4.5],
  ["primary-foreground", ["primary"], 4.5],
  ["danger-foreground", ["danger"], 4.5],
  ["tooltip-foreground", ["tooltip"], 4.5],
];

describe.each(Object.entries(themes))("%s theme tokens", (_, vars) => {
  it.each(PAIRS.flatMap(([fg, bgs, min]) => bgs.map((bg) => [fg, bg, min] as const)))(
    "%s on %s ≥ %d:1",
    (fg, bg, min) => {
      expect(vars.get(fg), `--${fg}`).toBeDefined();
      expect(vars.get(bg), `--${bg}`).toBeDefined();
      expect(contrast(vars.get(fg)!, vars.get(bg)!)).toBeGreaterThanOrEqual(min);
    },
  );
});

it("drops the old --surface-hover token", () => {
  expect(css).not.toContain("--surface-hover");
});
