import { cookies } from "next/headers";
import { route } from "@/server/http";
import { finishLogin, LOGIN_COOKIE } from "@/server/login";
import { currentMember } from "@/server/session";
import { keepTicket, originOf } from "../ticket";

export const maxDuration = 60;

/** Where Facebook sends people back to. The code in the address is used up here and does not stay in it. */
export const GET = route(async (request) => {
  const query = new URL(request.url).searchParams;
  const origin = originOf(request);
  const next = await finishLogin(await currentMember(), (await cookies()).get(LOGIN_COOKIE)?.value, { code: query.get("code"), state: query.get("state") }, origin);
  await keepTicket(next, origin);
  return new Response(null, { status: 303, headers: { location: next === null ? "/?view=connections" : "/connect", "cache-control": "no-store" } });
});
