import { cookies } from "next/headers";
import { env } from "@/server/env";
import { LOGIN_COOKIE, LOGIN_SECONDS } from "@/server/login";

/** Meta compares the whole address, so it must not depend on how the app was reached. */
export const originOf = (request: Request) => new URL(env.APP_URL ?? request.url).origin;

/** Lax, because the way back from Facebook starts on another site. */
export async function keepTicket(ticket: string | null, origin: string): Promise<void> {
  const jar = await cookies();
  if (ticket === null) jar.delete(LOGIN_COOKIE);
  else jar.set(LOGIN_COOKIE, ticket, { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/", maxAge: LOGIN_SECONDS });
}
