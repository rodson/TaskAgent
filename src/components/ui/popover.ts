"use client";

import { useLayoutEffect } from "react";

/**
 * 路由被 <Activity> 隐藏时关闭弹层（002 research R5）：开启 cacheComponents 后，离开的页面只是
 * 隐藏不卸载，开着的菜单会在返回时仍然开着。见 node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md
 */
export function useClosePopoverOnHide(id: string) {
  useLayoutEffect(
    () => () => {
      const el = document.getElementById(id);
      if (el?.matches(":popover-open")) el.hidePopover();
    },
    [id],
  );
}

/**
 * 桌面端把弹层锚定在触发按钮旁（CSS 锚定定位，globals.css 中 @supports 才生效；
 * 不支持的浏览器回退为居中浮层）。anchor-name 必须是合法的 dashed-ident。
 */
export function anchorStyles(id: string) {
  const name = `--a-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
  // React 的 CSSProperties 还没有这两个属性的类型
  return {
    trigger: { anchorName: name } as React.CSSProperties,
    popover: { positionAnchor: name } as React.CSSProperties,
  };
}
