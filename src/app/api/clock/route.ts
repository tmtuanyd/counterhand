import { eq, sql } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/server/db/client";
import { workspaces } from "@/server/db/schema";
import { runDue } from "@/server/due";
import { AppError } from "@/server/errors";
import { readBody, route } from "@/server/http";
import { currentMember } from "@/server/session";
import { nextFollowUp } from "@/server/views";
import { shopNow, touch } from "@/server/workspace";

export const maxDuration = 60;

const schema = z.object({ to: z.enum(["next_follow_up", "tomorrow"]) });

/** Moves the demo's clock, so nobody has to wait a day to see a follow-up. */
export const POST = route(async (request) => {
  const member = await currentMember();
  if (!member.isDemo) throw new AppError("not_allowed", "Only the demo's clock can be moved.");
  const { to } = await readBody(request, schema);
  const { workspaceId } = member;
  const now = await shopNow(db(), workspaceId);
  const target = to === "tomorrow" ? new Date(now.getTime() + 24 * 3_600_000) : await nextFollowUp(workspaceId, now);
  if (!target) throw new AppError("conflict", "No follow-up is planned.");
  // One second past it, so that it is due.
  const skipMs = target.getTime() - now.getTime() + 1000;
  await db()
    .update(workspaces)
    .set({ clockOffsetMs: sql`${workspaces.clockOffsetMs} + ${skipMs}::bigint` })
    .where(eq(workspaces.id, workspaceId));
  await touch(db(), workspaceId);
  after(() => runDue(workspaceId));
  return new Response(null, { status: 204 });
});
