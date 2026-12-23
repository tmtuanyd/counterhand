/** Demo visitors. */
export const SESSION_COOKIE = "counterhand_session";

/** Supabase logins. Scripts on the page never need them, so they cannot read them. */
export const AUTH_COOKIE = {
  name: "counterhand_auth",
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure: process.env.APP_URL?.startsWith("https://") ?? false,
} as const;
