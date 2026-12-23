import { sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { logError } from "@/server/log";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    await db().execute(sql`select 1`);
    return Response.json({ status: "ok" });
  } catch (error) {
    logError("health.database", error);
    return Response.json({ status: "no database" }, { status: 503 });
  }
}
