import { sql } from "drizzle-orm";
import { connection } from "next/server";

import { db } from "@/db";

// 部署探活：同时检查数据库连通性
export async function GET() {
  await connection();
  try {
    await db.run(sql`select 1`);
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "error" }, { status: 503 });
  }
}
