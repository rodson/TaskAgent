"use client";

import { Icon, type IconName } from "@/components/ui/icon";
import { anchorStyles, useClosePopoverOnHide } from "@/components/ui/popover";

/**
 * 工具条按钮 + 原生 popover（无 JS 也可打开）；面板中的输入框属于外层表单，随表单一起提交。
 * tooltip 是按钮的简短说明（悬停/聚焦时显示，也是面板标题）；已设置值时按钮带 data-active 与圆点。
 */
export function Picker({
  id,
  label,
  tooltip,
  icon,
  active,
  disabled,
  disabledReason,
  children,
}: {
  id: string;
  label: string;
  tooltip: string;
  icon: IconName;
  active?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  children: React.ReactNode;
}) {
  useClosePopoverOnHide(id);
  const anchor = anchorStyles(id);
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        style={anchor.trigger}
        aria-label={label}
        data-tooltip={tooltip}
        data-active={active ? "" : undefined}
        aria-describedby={disabled && disabledReason ? `${id}-reason` : undefined}
        disabled={disabled}
        className={`relative flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-hover active:bg-selected disabled:cursor-not-allowed disabled:opacity-40 ${active ? "text-foreground" : "text-muted"}`}
      >
        <Icon name={icon} />
        {active && (
          <span
            aria-hidden
            className="absolute top-2 right-2 size-1.5 rounded-full bg-foreground"
          />
        )}
      </button>
      {disabled && disabledReason && (
        <span id={`${id}-reason`} className="sr-only">
          {disabledReason}
        </span>
      )}
      <div
        id={id}
        popover="auto"
        aria-label={label}
        style={anchor.popover}
        className={popoverClass}
      >
        {children}
        <button
          type="button"
          popoverTarget={id}
          popoverTargetAction="hide"
          className="mt-1 min-h-11 w-full rounded-[10px] text-body text-muted hover:bg-hover active:bg-selected"
        >
          完成
        </button>
      </div>
    </>
  );
}

/**
 * 所有菜单与选择面板共用的外观（data-model §1：描边 + 阴影）；位置、尺寸、圆角与动效见
 * globals.css .menu-popover（手机为底部面板，桌面锚定在按钮旁），宽度用 --popover-width 调整
 */
export const popoverClass =
  "menu-popover overflow-y-auto border border-border bg-surface text-foreground shadow-popover";

/** 面板内分组标题（legend） */
export const legendClass = "px-3 py-2 text-label text-muted";

export const optionClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-body hover:bg-hover active:bg-selected has-[:checked]:font-medium";
