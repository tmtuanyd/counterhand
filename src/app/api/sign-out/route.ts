import { z } from "zod";
import { readBody, route } from "@/server/http";
import { authClient } from "@/server/supabase";

export const POST = route(async (request) => {
  await readBody(request, z.object({}));
  // This browser only. A colleague's phone with the same login stays signed in.
  await (await authClient()).auth.signOut({ scope: "local" });
  return new Response(null, { status: 204 });
});
