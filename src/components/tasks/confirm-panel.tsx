"use client";

import Link from "next/link";
import { useEffect, useId, useRef } from "react";

/**
 * 需二次确认时由 action 返回 needsConfirm 渲染的内联确认区（非模态，research R2）。
 * “确认”按钮由调用方放在自己的 <form> 中（携带 confirm=1 或 scope 等隐藏字段），因此无 JS 也可用。
 */
export function ConfirmPanel({
  title,
  description,
  children,
  cancelHref,
  onCancel,
}: {
  title: string;
  description?: string;
  /** 确认表单（一个或多个） */
  children: React.ReactNode;
  /** 无 JS 时“取消”回到的地址 */
  cancelHref: string;
  onCancel?: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const headingRef = useRef<HTMLParagraphElement>(null);

  // 出现时把焦点移到标题，读屏会播报确认内容
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm"
    >
      <p id={titleId} ref={headingRef} tabIndex={-1} className="font-medium outline-none">
        {title}
      </p>
      {description && (
        <p id={descriptionId} className="text-sm text-muted">
          {description}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {children}
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-full border border-border px-4 text-sm hover:bg-surface-hover active:bg-surface-hover"
          >
            取消
          </button>
        ) : (
          <Link
            href={cancelHref}
            className="flex min-h-11 items-center rounded-full border border-border px-4 text-sm hover:bg-surface-hover active:bg-surface-hover"
          >
            取消
          </Link>
        )}
      </div>
    </div>
  );
}
