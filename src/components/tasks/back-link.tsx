"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { Icon } from "@/components/ui/icon";

const KEY = "last-list-url";

/** 列表页挂载时记下当前列表地址，供详情页判断“上一页是应用内列表”（002 research R7） */
export function RememberListUrl() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  useEffect(() => {
    const qs = searchParams.toString();
    sessionStorage.setItem(KEY, qs ? `${pathname}?${qs}` : pathname);
  }, [pathname, searchParams]);
  return null;
}

/**
 * 详情页“返回列表”：上一页是应用内列表时用浏览器后退——cacheComponents 下列表路由被 <Activity>
 * 保留，滚动位置、筛选与展开的分组都原样恢复（FR-016）；直接打开详情或无 JS 时链接到 /。
 */
export function BackLink() {
  const router = useRouter();
  return (
    <Link
      href="/"
      aria-label="返回列表"
      data-tooltip="返回列表"
      onClick={(event) => {
        if (sessionStorage.getItem(KEY) && window.history.length > 1) {
          event.preventDefault();
          router.back();
        }
      }}
      className="flex size-11 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-hover active:bg-selected"
    >
      <Icon name="arrow-left" />
    </Link>
  );
}
