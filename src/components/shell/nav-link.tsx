"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { emptyActionClass } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";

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
export function onSelect(href: string) {
  const sidebar = document.getElementById("sidebar");
  if (sidebar?.matches(":popover-open")) sidebar.hidePopover();
  const target = FOCUS_TARGETS[href];
  if (target) requestAnimationFrame(() => visibleTarget(target)?.focus());
}

/** 图标默认弱化，当前项转为前景色；选中态用叠加底色 + 字重，不只靠颜色（FR-009） */
const itemClass =
  "flex min-h-11 items-center gap-3 rounded-[10px] px-3 text-body hover:bg-hover active:bg-selected aria-[current=page]:bg-selected aria-[current=page]:font-medium [&_svg]:text-muted aria-[current=page]:[&_svg]:text-foreground";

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

/**
 * 跳到 Composer 并聚焦输入框。icon：移动端顶栏的图标按钮（桌面端侧栏已有同一入口，不重复）；
 * text：空状态里的“添加任务”按钮。
 */
export function NewTaskLink({ variant = "icon" }: { variant?: "icon" | "text" }) {
  if (variant === "text") {
    return (
      <Link href="/#composer" onClick={() => onSelect("/#composer")} className={emptyActionClass}>
        <Icon name="plus" size="sm" />
        添加任务
      </Link>
    );
  }
  return (
    <Link
      href="/#composer"
      aria-label="新建任务"
      data-tooltip="新建任务"
      onClick={() => onSelect("/#composer")}
      className="flex size-11 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-hover active:bg-selected lg:hidden"
    >
      <Icon name="square-pen" />
    </Link>
  );
}
