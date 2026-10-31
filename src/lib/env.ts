import "server-only";
import { z } from "zod";

import { isValidTimeZone } from "@/features/tasks/time";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // 本地开发用 SQLite 文件；生产可换成 Turso/libSQL 远程地址（libsql://...）
  DATABASE_URL: z.string().min(1).default("file:./data/local.db"),
  DATABASE_AUTH_TOKEN: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  // 无 tz cookie（首次访问或无 JS）时用于日期格式化与相对时间解析的回退时区
  APP_TIMEZONE: z
    .string()
    .default("Asia/Shanghai")
    .refine(isValidTimeZone, "必须是合法的 IANA 时区名"),
});

export const env = envSchema.parse(process.env);
