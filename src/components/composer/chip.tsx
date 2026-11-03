import { Icon, type IconName } from "@/components/ui/icon";

/** Composer 输入框上方显示已设置的值（图标 + 文字 + 清除按钮）；清除按钮的可访问名称为“清除{字段名}” */
export function Chip({
  icon,
  filled,
  children,
  clearLabel,
  onClear,
}: {
  icon: IconName;
  filled?: boolean;
  children: React.ReactNode;
  clearLabel: string;
  onClear: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-selected pl-3 text-meta">
      <Icon name={icon} size="sm" filled={filled} />
      {children}
      <button
        type="button"
        aria-label={clearLabel}
        onClick={onClear}
        className="-my-1 -ml-1.5 flex size-11 items-center justify-center rounded-full text-muted hover:text-foreground"
      >
        <Icon name="x" size="sm" />
      </button>
    </span>
  );
}
