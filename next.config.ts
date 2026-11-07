import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // E2E 时隐藏开发指示器：手机视口下它会盖住底部输入框的第一个按钮（编译与运行时错误仍会显示）
  ...(process.env.E2E === "1" ? { devIndicators: false as const } : {}),
  // E2E 用独立 distDir，避免与同时运行的 next dev 抢同一个 .next/dev/lock
  ...(process.env.E2E === "1" ? { distDir: ".next/e2e" } : {}),
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
