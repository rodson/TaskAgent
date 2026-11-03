"use client";

import { useCallback, useSyncExternalStore } from "react";

import { useToast } from "./toast-region";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function useOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * 表单 onSubmit 增强：断网时阻止提交并提示，表单内容保持不变。
 * 在 onSubmit 中 preventDefault() 会让 React 跳过该表单的 action。
 */
export function useOfflineGuard() {
  const showToast = useToast();
  return useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      if (navigator.onLine) return true;
      event.preventDefault();
      showToast({
        tone: "alert",
        icon: "wifi-off",
        message: "网络不可用，未保存",
        durationMs: 5000,
      });
      return false;
    },
    [showToast],
  );
}
