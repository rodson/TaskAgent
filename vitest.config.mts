import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // server-only 在非 React Server 环境下会抛错；测试中替换为空模块，使 DAL 与 action 可被导入
      "server-only": fileURLToPath(new URL("./src/test/server-only.ts", import.meta.url)),
    },
  },
  test: {
    // 同时匹配 *.test.ts 与 *.integration.test.ts
    include: ["src/**/*.test.{ts,tsx}"],
    // 默认 node；需要 DOM 的测试在文件顶部写 `// @vitest-environment happy-dom`
    environment: "node",
  },
});
