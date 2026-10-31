"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const COOKIE = "tz";
const ONE_YEAR = 60 * 60 * 24 * 365;

/** 把浏览器时区写入 tz cookie，供服务端格式化日期与解析相对时间（research R3） */
export function TimezoneSync() {
  const router = useRouter();

  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const current = document.cookie
      .split("; ")
      .find((c) => c.startsWith(`${COOKIE}=`))
      ?.slice(COOKIE.length + 1);
    if (!tz || decodeURIComponent(current ?? "") === tz) return;
    document.cookie = `${COOKIE}=${encodeURIComponent(tz)}; max-age=${ONE_YEAR}; path=/; samesite=lax`;
    // 服务端此前按回退时区渲染，刷新一次以使用真实时区
    router.refresh();
  }, [router]);

  return null;
}
