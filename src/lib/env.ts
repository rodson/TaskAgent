import "server-only";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // 本地开发用 SQLite 文件；生产可换成 Turso/libSQL 远程地址（libsql://...）
  DATABASE_URL: z.string().min(1).default("file:./data/local.db"),
  DATABASE_AUTH_TOKEN: z
    .string()
    .optional()
    .transform((v) => v || undefined),
});

export const env = envSchema.parse(process.env);
