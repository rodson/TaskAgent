import "server-only";
import { cookies } from "next/headers";

import { env } from "@/lib/env";
import { isValidTimeZone } from "./time";

export const TIMEZONE_COOKIE = "tz";

/** 用户时区：客户端 <TimezoneSync> 写入的 tz cookie，非法或缺失时回退 APP_TIMEZONE（research R3） */
export async function resolveTimeZone(): Promise<string> {
  try {
    const tz = (await cookies()).get(TIMEZONE_COOKIE)?.value;
    return tz && isValidTimeZone(tz) ? tz : env.APP_TIMEZONE;
  } catch {
    // Next.js 16.4.3 在 Server Action 返回校验错误后的整页重渲染中，cookies() 可能抛
    // InvariantError（底层 cookies 对象不匹配），无 JS 的校验失败提交会走到这条路径。
    // 回退到 APP_TIMEZONE 与首访（tz cookie 尚未写入）行为一致，不影响计划日期（日历日）。
    return env.APP_TIMEZONE;
  }
}
