import { SidebarToggle } from "./sidebar-toggle";

/**
 * 顶部细栏：左侧按钮（默认侧栏开关，详情页为“返回列表”）、视图标题与可选副标题、右侧操作。
 * 搜索、筛选、排序不在这里，而在列表页内容顶部的工具栏（002 research R6）。
 */
export function TopBar({
  title,
  subtitle,
  leading = <SidebarToggle />,
  actions,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  leading?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex min-h-14 w-full max-w-3xl items-center gap-1 px-2">
        {leading}
        <div className="min-w-0 flex-1 px-1">
          <h1 className="truncate text-title">{title}</h1>
          {subtitle && <p className="truncate text-meta text-muted">{subtitle}</p>}
        </div>
        {actions}
      </div>
    </header>
  );
}
