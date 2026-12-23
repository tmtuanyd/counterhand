import { eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { workspaces } from "@/server/db/schema";
import { env } from "@/server/env";
import { requireToken, route } from "@/server/http";
import { loadStats, STATS_DAYS } from "@/server/stats";

/** The numbers for n8n's morning message, one entry per shop. */
export const GET = route(async (request) => {
  requireToken(request, env.AUTOMATION_TOKEN);
  const shops = await db().select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.isDemo, false));
  const reports = await Promise.all(
    shops.map(async ({ id }) => {
      const { chats, withoutPerson, won, revenue, team } = await loadStats(id);
      return { shop: id, days: STATS_DAYS, chats, withoutPerson, won, revenue, openWithPeople: team.reduce((sum, { open }) => sum + open, 0) };
    }),
  );
  return Response.json({ reports });
});
