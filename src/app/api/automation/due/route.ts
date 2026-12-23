import { runDueEverywhere } from "@/server/due";
import { env } from "@/server/env";
import { requireToken, route } from "@/server/http";

export const maxDuration = 300;

/** n8n calls this every few minutes. It sends due follow-ups and picks up anything a crashed request left behind. */
export const POST = route(async (request) => {
  requireToken(request, env.AUTOMATION_TOKEN);
  return Response.json({ shops: await runDueEverywhere() });
});
