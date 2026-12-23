import { cookies } from "next/headers";
import { z } from "zod";
import { readBody, route } from "@/server/http";
import { chooseAccount, LOGIN_COOKIE } from "@/server/login";
import { currentMember } from "@/server/session";
import { keepTicket, originOf } from "./ticket";

export const maxDuration = 60;

/** Which of several shared numbers or pages this shop uses. */
export const POST = route(async (request) => {
  const { id } = await readBody(request, z.object({ id: z.string().max(40) }));
  await chooseAccount(await currentMember(), (await cookies()).get(LOGIN_COOKIE)?.value, id);
  await keepTicket(null, originOf(request));
  return Response.json(null);
});
