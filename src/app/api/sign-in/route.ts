import { z } from "zod";
import { AppError } from "@/server/errors";
import { readBody, route } from "@/server/http";
import { authClient } from "@/server/supabase";

const schema = z.object({ email: z.email(), password: z.string().min(1).max(200) });

export const POST = route(async (request) => {
  const { error } = await (await authClient()).auth.signInWithPassword(await readBody(request, schema));
  if (error?.status === 429) throw new AppError("too_many", "Too many attempts. Please wait a few minutes.");
  if (error) throw new AppError("not_allowed", "The email address or the password is wrong.");
  return new Response(null, { status: 204 });
});
