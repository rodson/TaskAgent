import "server-only";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

import { env } from "@/lib/env";
import * as schema from "./schema";

// 开发模式下 HMR 会重复执行模块，复用同一个连接
const globalForDb = globalThis as unknown as { libsqlClient?: Client };

const client =
  globalForDb.libsqlClient ??
  createClient({ url: env.DATABASE_URL, authToken: env.DATABASE_AUTH_TOKEN });

if (env.NODE_ENV !== "production") globalForDb.libsqlClient = client;

// libSQL 的每个连接默认开启外键约束（PRAGMA foreign_keys = ON），ON DELETE CASCADE / SET NULL 可直接生效
export const db = drizzle(client, { schema });
