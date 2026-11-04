import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // 测试产物
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    // 通用忽略（与 .gitignore 保持一致）
    "node_modules/**",
    "dist/**",
    "*.min.js",
  ]),
]);

export default eslintConfig;
