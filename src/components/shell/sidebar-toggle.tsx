"use client";

import { useEffect } from "react";

const STORAGE_KEY = "sidebar-collapsed";
const DESKTOP = "(min-width: 1024px)";

function setCollapsed(collapsed: boolean) {
  document.documentElement.toggleAttribute("data-sidebar-collapsed", collapsed);
}

/**
 * 移动端：popovertarget 打开侧栏抽屉（无 JS 可用）。
 * 桌面端：切换侧栏收起，状态存 localStorage（仅为增强）。
 */
export function SidebarToggle() {
  useEffect(() => {
    if (window.matchMedia(DESKTOP).matches && localStorage.getItem(STORAGE_KEY) === "1") {
      setCollapsed(true);
    }
  }, []);

  return (
    <button
      type="button"
      popoverTarget="sidebar"
      aria-label="打开侧栏"
      onClick={(event) => {
        if (!window.matchMedia(DESKTOP).matches) return;
        // 阻止 popovertarget 的默认行为，桌面端改为收起/展开常驻侧栏
        event.preventDefault();
        const collapsed = !document.documentElement.hasAttribute("data-sidebar-collapsed");
        setCollapsed(collapsed);
        localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
      }}
      className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-hover active:bg-surface-hover"
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
      </svg>
    </button>
  );
}
