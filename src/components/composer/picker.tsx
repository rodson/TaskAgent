"use client";

/** 工具条按钮 + 原生 popover（无 JS 也可打开）；面板中的输入框属于外层表单，随表单一起提交 */
export function Picker({
  id,
  label,
  icon,
  active,
  disabled,
  disabledReason,
  children,
}: {
  id: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={label}
        aria-describedby={disabled && disabledReason ? `${id}-reason` : undefined}
        disabled={disabled}
        className={`flex size-11 shrink-0 items-center justify-center rounded-full text-lg hover:bg-surface-hover active:bg-surface-hover disabled:opacity-40 ${active ? "text-foreground" : "text-muted"}`}
      >
        <span aria-hidden>{icon}</span>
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
        className="menu-popover m-auto max-h-[70dvh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-border bg-surface p-2 text-foreground shadow-lg"
      >
        {children}
        <button
          type="button"
          popoverTarget={id}
          popoverTargetAction="hide"
          className="mt-1 min-h-11 w-full rounded-lg text-sm text-muted hover:bg-surface-hover"
        >
          完成
        </button>
      </div>
    </>
  );
}

export const optionClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm hover:bg-surface-hover has-[:checked]:font-medium";
