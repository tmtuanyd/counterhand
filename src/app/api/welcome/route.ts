import { z } from "zod";
import { AppError } from "@/server/errors";
import { readBody, route } from "@/server/http";
import { authClient } from "@/server/supabase";

const schema = z.object({ type: z.enum(["invite", "recovery"]), token: z.string().min(10).max(200), password: z.string().min(10, "Use at least 10 characters.").max(72) });

/** Accepts an invitation: the link proves who it is, and the person chooses a password. */
export const POST = route(async (request) => {
  const { type, token, password } = await readBody(request, schema);
  const client = await authClient();
  const { error } = await client.auth.verifyOtp({ type, token_hash: token });
  if (error) throw new AppError("not_allowed", "This link was used before or is too old. Ask your admin for a new one.");
  const { error: refused } = await client.auth.updateUser({ password });
  if (refused) throw new AppError("invalid", `${refused.message} Ask your admin for a new link and try another password.`);
  return new Response(null, { status: 204 });
});
