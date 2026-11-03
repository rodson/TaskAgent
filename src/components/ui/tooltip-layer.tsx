"use client";

import { useEffect, useRef } from "react";

const DELAY_MS = 400;
const GAP = 8;

/**
 * 全局唯一的文字提示（002 research R4）：鼠标悬停或键盘聚焦带 data-tooltip 的元素时，
 * 在其上方（空间不足时下方）显示说明。只是增强：提示对读屏隐藏（名称来自 aria-label），
 * 触屏不显示，无 JS 时按钮照常可用。
 */
export function TooltipLayer() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tip = ref.current!;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: HTMLElement | null = null;

    function hide() {
      clearTimeout(timer);
      current = null;
      if (tip.matches(":popover-open")) tip.hidePopover();
    }

    function show(target: HTMLElement) {
      const text = target.dataset.tooltip;
      if (!text || !target.isConnected) return;
      tip.textContent = text;
      tip.showPopover();
      const rect = target.getBoundingClientRect();
      const { width, height } = tip.getBoundingClientRect();
      const above = rect.top - GAP - height;
      const top = above >= GAP ? above : rect.bottom + GAP;
      const left = Math.min(
        Math.max(rect.left + rect.width / 2 - width / 2, GAP),
        window.innerWidth - width - GAP,
      );
      tip.style.top = `${top}px`;
      tip.style.left = `${left}px`;
    }

    function schedule(target: HTMLElement, delay: number) {
      if (target === current) return;
      hide();
      current = target;
      timer = setTimeout(() => show(target), delay);
    }

    const targetOf = (event: Event) =>
      event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tooltip]") : null;

    function onPointerOver(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      const target = targetOf(event);
      if (target) schedule(target, DELAY_MS);
    }
    function onPointerOut(event: PointerEvent) {
      const target = targetOf(event);
      if (target && target === current && !target.contains(event.relatedTarget as Node)) hide();
    }
    function onFocusIn(event: FocusEvent) {
      const target = targetOf(event);
      if (target && target.matches(":focus-visible")) schedule(target, 0);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") hide();
    }

    document.addEventListener("pointerover", onPointerOver);
    document.addEventListener("pointerout", onPointerOut);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", hide, true);
    return () => {
      hide();
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", hide, true);
    };
  }, []);

  return <div ref={ref} popover="manual" aria-hidden className="tooltip" />;
}
