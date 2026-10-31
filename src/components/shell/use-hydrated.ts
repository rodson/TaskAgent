"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** 服务端渲染与水合期间为 false，水合完成后为 true；用于区分“无 JS”与“有 JS”两条路径 */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
