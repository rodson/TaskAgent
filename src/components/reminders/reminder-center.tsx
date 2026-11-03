"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useToast } from "@/components/shell/toast-region";
import { markRemindersSeen } from "@/features/tasks/actions";
import type { DueReminder } from "@/features/tasks/queries";

// 本次会话中已显示过的提醒（taskId + 提醒时刻），同一提醒在多个页面间也只显示一次
const shown = new Set<string>();
const keyOf = (r: DueReminder) => `${r.taskId}:${r.remindAt.getTime()}`;

// setTimeout 的最大延时约 24.8 天；这里只接收未来 24 小时内的提醒，远小于上限
const MAX_DELAY = 24 * 60 * 60 * 1000;

/**
 * 应用内提醒（FR-022、research R7）：已到期的立即显示，未来 24 小时内的到点显示；
 * 显示后标记为已查看，之后不再出现。页面重新可见时刷新，拉取期间新到期的提醒。
 */
export function ReminderCenter({ reminders }: { reminders: DueReminder[] }) {
  const showToast = useToast();
  const router = useRouter();

  useEffect(() => {
    function show(list: DueReminder[]) {
      const fresh = list.filter((r) => !shown.has(keyOf(r)));
      if (fresh.length === 0) return;
      for (const r of fresh) {
        shown.add(keyOf(r));
        // 需手动关闭（不设 durationMs）
        showToast({
          message: `${r.title} · 截止 ${r.dueLabel}`,
          icon: "bell",
          action: { label: "查看", onClick: () => router.push(`/tasks/${r.taskId}`) },
        });
      }
      void markRemindersSeen(fresh.map((r) => r.taskId));
    }

    const now = Date.now();
    show(reminders.filter((r) => r.remindAt.getTime() <= now));
    const timers = reminders
      .filter((r) => r.remindAt.getTime() > now && r.remindAt.getTime() - now <= MAX_DELAY)
      .map((r) => setTimeout(() => show([r]), r.remindAt.getTime() - Date.now()));
    return () => timers.forEach(clearTimeout);
  }, [reminders, showToast, router]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  return null;
}
