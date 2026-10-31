import { Suspense } from "react";

import { NavLink, StaticNavLink } from "./nav-link";

const NAV = [
  { href: "/", label: "全部任务", icon: "▣" },
  // “已延期”入口在 US2 的状态筛选可用后加入（T065）
  { href: "/trash", label: "回收站", icon: "🗑" },
  { href: "/manage", label: "管理", icon: "⚙" },
] as const;

function NavItems({ Item }: { Item: typeof NavLink }) {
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
        {NAV.map((item) => (
          <Item key={item.href} href={item.href}>
            <span aria-hidden className="w-4 text-center">
              {item.icon}
            </span>
            {item.label}
          </Item>
        ))}
      </div>
    </>
  );
}

/**
 * 侧栏：移动端（<1024px）为 popover 抽屉，桌面端常驻 260px（样式见 globals.css #sidebar）。
 * children 为后续故事追加的分组（项目、标签）。
 */
export function Sidebar({ children }: { children?: React.ReactNode }) {
  return (
    <div id="sidebar" popover="auto" className="shrink-0 flex-col bg-sidebar text-foreground">
      <nav
        aria-label="主导航"
        className="flex h-full w-full flex-col gap-4 overflow-y-auto px-2 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <p className="px-3 pt-2 text-base font-semibold">TaskAgent</p>
        {/* NavLink 读取 searchParams，需在 Suspense 内；占位为不带当前项标记的同样链接 */}
        <Suspense fallback={<NavItems Item={StaticNavLink} />}>
          <NavItems Item={NavLink} />
        </Suspense>
        {children}
      </nav>
    </div>
  );
}
