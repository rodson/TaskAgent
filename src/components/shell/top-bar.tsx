import { SidebarToggle } from "./sidebar-toggle";

/** 顶部细栏：侧栏开关、当前视图标题、右侧操作区（筛选 / 排序 / 搜索） */
export function TopBar({
  title,
  children,
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-1 px-2">
        <SidebarToggle />
        <h1 className="min-w-0 flex-1 truncate px-1 text-base font-semibold">{title}</h1>
        {children}
      </div>
    </header>
  );
}
