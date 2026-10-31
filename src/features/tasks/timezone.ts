import "server-only";
import { cookies } from "next/headers";

import { env } from "@/lib/env";
import { isValidTimeZone } from "./time";

export const TIMEZONE_COOKIE = "tz";

/** 用户时区：客户端 <TimezoneSync> 写入的 tz cookie，非法或缺失时回退 APP_TIMEZONE（research R3） */
export async function resolveTimeZone(): Promise<string> {
  const tz = (await cookies()).get(TIMEZONE_COOKIE)?.value;
  return tz && isValidTimeZone(tz) ? tz : env.APP_TIMEZONE;
}
