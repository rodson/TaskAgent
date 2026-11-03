"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { Icon, type IconName } from "@/components/ui/icon";

type ToastAction = { label: string; onClick: () => void };

export type ToastInput = {
  /** status：一般提示（提醒、撤销）；alert：离线、失败等需要立即播报的提示 */
  tone?: "status" | "alert";
  message: string;
  /** 左侧语义图标；alert 默认为 circle-alert */
  icon?: IconName;
  action?: ToastAction;
  /** 不传则需手动关闭 */
  durationMs?: number;
};

type Toast = ToastInput & { id: number };

const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast 必须在 <ToastProvider> 内使用");
  return show;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const show = useCallback((toast: ToastInput) => {
    const id = nextId.current++;
    setToasts((list) => [...list, { ...toast, id }]);
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex flex-col items-center gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        {/* 两个 live region 必须先于内容存在，读屏才能播报 */}
        <div role="status" className="flex w-full max-w-md flex-col gap-2">
          {toasts
            .filter((t) => t.tone !== "alert")
            .map((t) => (
              <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
            ))}
        </div>
        <div role="alert" className="flex w-full max-w-md flex-col gap-2">
          {toasts
            .filter((t) => t.tone === "alert")
            .map((t) => (
              <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
            ))}
        </div>
      </div>
    </ToastContext>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    if (!toast.durationMs) return;
    const timer = setTimeout(() => onDismiss(toast.id), toast.durationMs);
    return () => clearTimeout(timer);
  }, [toast.id, toast.durationMs, onDismiss]);

  const icon = toast.icon ?? (toast.tone === "alert" ? "circle-alert" : undefined);
  const alert = toast.tone === "alert";

  return (
    <div className="toast-enter pointer-events-auto flex items-center gap-1 rounded-[14px] border border-border bg-surface py-1 pr-1 pl-4 shadow-popover">
      {icon && (
        <Icon name={icon} size="sm" className={`mr-1.5 ${alert ? "text-danger" : "text-muted"}`} />
      )}
      <p className={`min-w-0 flex-1 py-2 text-body ${alert ? "text-danger" : ""}`}>
        {toast.message}
      </p>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action!.onClick();
            onDismiss(toast.id);
          }}
          className="min-h-11 shrink-0 rounded-full px-3 text-body font-medium underline-offset-4 hover:bg-hover active:bg-selected"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="关闭"
        data-tooltip="关闭"
        onClick={() => onDismiss(toast.id)}
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover active:bg-selected"
      >
        <Icon name="x" size="sm" />
      </button>
    </div>
  );
}
