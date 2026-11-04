import { Suspense } from "react";

import { Icon, type IconName } from "@/components/ui/icon";
import { getOverdueCount } from "@/features/tasks/queries";
import { NavLink, StaticNavLink } from "./nav-link";
import { SidebarGroups, SidebarGroupsSkeleton } from "./sidebar-groups";

const NAV: { href: string; label: string; icon: IconName; countKey?: "overdue" }[] = [
  { href: "/plan?scope=day&mode=plan", label: "今天", icon: "calendar" },
  { href: "/plan?scope=week&mode=plan", label: "本周", icon: "calendar-range" },
  { href: "/", label: "全部任务", icon: "list-todo" },
  { href: "/?status=overdue", label: "已延期", icon: "clock-alert", countKey: "overdue" },
  { href: "/trash", label: "回收站", icon: "trash-2" },
  { href: "/manage", label: "管理", icon: "settings-2" },
];

type Counts = { overdue?: number };

function NavItems({ Item, counts = {} }: { Item: typeof NavLink; counts?: Counts }) {
  return (
    <>
      <div className="flex flex-col gap-0.5">
        <Item href="/#composer">
          <Icon name="square-pen" />
          新建任务
        </Item>
        <Item href="/?focus=search">
          <Icon name="search" />
          搜索任务
        </Item>
      </div>
      <div className="flex flex-col gap-0.5 border-t border-border pt-3">
        {NAV.map((item) => {
          const count = item.countKey ? counts[item.countKey] : undefined;
          return (
            <Item key={item.href} href={item.href}>
              <Icon name={item.icon} />
              <span className="flex-1">{item.label}</span>
              {!!count && <span className="text-meta text-muted tabular-nums">{count}</span>}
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

/** 产品标志：圆角方形内的“圆圈 + 对勾”，与 app/icon.svg 同款（research R11），随主题反色 */
function BrandMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={24} height={24} className="shrink-0">
      <rect width="24" height="24" rx="7" fill="currentColor" />
      <g
        fill="none"
        stroke="var(--background)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="6" />
        <path d="m9.5 12 1.75 1.75L14.5 10.5" />
      </g>
    </svg>
  );
}

/** 侧栏：移动端（<1024px）为 popover 抽屉，桌面端常驻 260px（样式见 globals.css #sidebar） */
export function Sidebar() {
  return (
    <div id="sidebar" popover="auto" className="shrink-0 flex-col bg-sidebar text-foreground">
      <nav
        aria-label="主导航"
        className="flex h-full w-full flex-col gap-3 overflow-y-auto px-2 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <p className="flex min-h-11 items-center gap-2 px-3 text-[15px] font-semibold">
          <BrandMark />
          TaskAgent
        </p>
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
