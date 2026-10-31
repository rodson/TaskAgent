/** Composer 输入框上方显示已设置的值（如“⚑ 高 ✕”）；✕ 的可访问名称为“清除{字段名}” */
export function Chip({
  children,
  clearLabel,
  onClear,
}: {
  children: React.ReactNode;
  clearLabel: string;
  onClear: () => void;
}) {
  return (
    <span className="inline-flex items-center rounded-full bg-surface-hover pl-3 text-sm">
      {children}
      <button
        type="button"
        aria-label={clearLabel}
        onClick={onClear}
        className="-my-1 flex size-11 items-center justify-center rounded-full text-muted hover:text-foreground"
      >
        ✕
      </button>
    </span>
  );
}
