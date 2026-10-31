"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

/** 链接对应要聚焦的输入框（data-focus）；已在当前页时客户端导航不会重新挂载组件 */
const FOCUS_TARGETS: Record<string, string> = {
  "/#composer": "composer",
  "/?focus=search": "search",
};

/** 之前访问过的路由会被隐藏后留在 DOM 中，只取可见的那个 */
function visibleTarget(name: string) {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-focus="${name}"]`)).find(
    (el) => el.getClientRects().length > 0,
  );
}

/** 选择后关闭移动端抽屉（无 JS 时整页跳转，抽屉自然关闭），并聚焦目标输入框 */
function onSelect(href: string) {
  const sidebar = document.getElementById("sidebar");
  if (sidebar?.matches(":popover-open")) sidebar.hidePopover();
  const target = FOCUS_TARGETS[href];
  if (target) requestAnimationFrame(() => visibleTarget(target)?.focus());
}

const itemClass =
  "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm hover:bg-surface-hover active:bg-surface-hover aria-[current=page]:bg-surface-hover aria-[current=page]:font-medium";

/** 侧栏条目：当前视图标记 aria-current="page"（路径与查询参数都一致才算当前） */
export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const url = new URL(href, "http://x");
  const current =
    url.pathname === pathname &&
    !url.hash &&
    url.searchParams.toString() === new URLSearchParams(searchParams).toString();

  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      onClick={() => onSelect(href)}
      className={itemClass}
    >
      {children}
    </Link>
  );
}

/** 读取 searchParams 前的静态占位：同样的链接，但不标记当前项 */
export function StaticNavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={itemClass}>
      {children}
    </Link>
  );
}
