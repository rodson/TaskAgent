import { Icon, type IconName } from "./icon";

/** 空状态里的操作按钮样式（与 NewTaskLink 的文字变体一致） */
export const emptyActionClass =
  "flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-body hover:bg-hover active:bg-selected";

/** 列表为空、无结果、回收站为空等场景：图标 + 一句说明 + 可选的下一步操作（002 FR-018、research R8） */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: IconName;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-selected text-muted">
        <Icon name={icon} size="lg" />
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-body font-medium">{title}</p>
        {description && <p className="text-meta text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
