import { vi } from "vitest";

/**
 * 集成测试中替代 Next.js 运行时 API 的 mock 工厂。用法：
 *
 *   vi.mock("next/cache", () => nextCacheMock);
 *   vi.mock("next/server", () => nextServerMock);
 *   vi.mock("next/headers", () => nextHeadersMock);
 *   vi.mock("next/navigation", () => nextNavigationMock);
 *
 * 由于 vi.mock 会被提升，工厂里引用的对象必须来自本模块的导出（而非测试文件内的局部变量）。
 */

export const nextCacheMock = {
  revalidatePath: vi.fn(),
};

const pendingAfter: Promise<unknown>[] = [];

export const nextServerMock = {
  // 测试中立即执行 after 回调；用 flushAfter() 等待其完成
  after: vi.fn((callback: () => unknown) => {
    pendingAfter.push(Promise.resolve().then(callback));
  }),
  connection: vi.fn(async () => {}),
};

export async function flushAfter() {
  await Promise.all(pendingAfter.splice(0));
}

export const cookieStore = { tz: undefined as string | undefined };

export const nextHeadersMock = {
  cookies: vi.fn(async () => ({
    get: (name: string) =>
      name === "tz" && cookieStore.tz ? { name, value: cookieStore.tz } : undefined,
  })),
};

export class RedirectError extends Error {
  constructor(public readonly url: string) {
    super(`NEXT_REDIRECT: ${url}`);
  }
}

export const nextNavigationMock = {
  redirect: vi.fn((url: string) => {
    throw new RedirectError(url);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
};
