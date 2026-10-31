import { Suspense } from "react";

import { getOverdueCount } from "@/features/tasks/queries";
import { NavLink, StaticNavLink } from "./nav-link";
import { SidebarGroups, SidebarGroupsSkeleton } from "./sidebar-groups";

const NAV = [
  { href: "/", label: "全部任务", icon: "▣" },
  { href: "/?status=overdue", label: "已延期", icon: "◷", countKey: "overdue" },
  { href: "/trash", label: "回收站", icon: "🗑" },
  { href: "/manage", label: "管理", icon: "⚙" },
] as const;

type Counts = { overdue?: number };

function NavItems({ Item, counts = {} }: { Item: typeof NavLink; counts?: Counts }) {
  return (
    <>
      <div className="flex flex-col gap-0.5">
        <Item href="/#composer">
          <span aria-hidden>✎</span>新建任务
        </Item>
        <Item href="/?focus=search">
          <span aria-hidden>⌕</span>搜索任务
        </Item>
      </div>
      <div className="flex flex-col gap-0.5">
        {NAV.map((item) => {
          const count = "countKey" in item ? counts[item.countKey] : undefined;
          return (
            <Item key={item.href} href={item.href}>
              <span aria-hidden className="w-4 text-center">
                {item.icon}
              </span>
              <span className="flex-1">{item.label}</span>
              {!!count && <span className="text-xs text-muted">{count}</span>}
            </Item>
          );
        })}
      </div>
    </>
  );
}

/** 读取“已延期”计数后渲染导航（读取 searchParams 与数据库，需在 Suspense 内） */
async function NavWithCounts() {
  return <NavItems Item={NavLink} counts={{ overdue: await getOverdueCount() }} />;
}

/** 侧栏：移动端（<1024px）为 popover 抽屉，桌面端常驻 260px（样式见 globals.css #sidebar） */
export function Sidebar() {
  return (
    <div id="sidebar" popover="auto" className="shrink-0 flex-col bg-sidebar text-foreground">
      <nav
        aria-label="主导航"
        className="flex h-full w-full flex-col gap-4 overflow-y-auto px-2 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <p className="px-3 pt-2 text-base font-semibold">TaskAgent</p>
        {/* NavLink 读取 searchParams，需在 Suspense 内；占位为不带当前项标记的同样链接 */}
        <Suspense fallback={<NavItems Item={StaticNavLink} />}>
          <NavWithCounts />
        </Suspense>
        <Suspense fallback={<SidebarGroupsSkeleton />}>
          <SidebarGroups />
        </Suspense>
      </nav>
    </div>
  );
}
