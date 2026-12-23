import { AppError } from "@/server/errors";
import { route } from "@/server/http";
import { readKind, startLogin } from "@/server/login";
import { currentMember } from "@/server/session";
import { keepTicket, originOf } from "../ticket";

/** Sends an admin to Facebook, to share a number or a page with this app. */
export const GET = route(async (request) => {
  const kind = readKind(new URL(request.url).searchParams.get("kind"));
  if (!kind) throw new AppError("not_found", "There is no such sign-in.");
  const origin = originOf(request);
  const { url, ticket } = startLogin(await currentMember(), kind, origin);
  await keepTicket(ticket, origin);
  return new Response(null, { status: 303, headers: { location: url, "cache-control": "no-store" } });
});
