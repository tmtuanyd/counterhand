import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { AUTH_COOKIE } from "@/session-cookie";
import { env } from "./env";
import { AppError } from "./errors";
import { logError } from "./log";

export function isAuthConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY);
}

/** Supabase Auth for the person behind this request. */
export async function authClient(): Promise<SupabaseClient> {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) throw new AppError("not_found", "Logins need a Supabase project, and none is connected here.");
  const store = await cookies();
  return createServerClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: AUTH_COOKIE,
    cookies: {
      getAll: () => store.getAll(),
      setAll(changed) {
        try {
          for (const { name, value, options } of changed) store.set(name, value, options);
        } catch {
          // Pages cannot write cookies. proxy.ts has refreshed the login before the page runs.
        }
      },
    },
  });
}

/** The id of the signed-in user. `getClaims` checks the token's signature; the cookie alone proves nothing. */
export async function signedInUserId(): Promise<string | null> {
  if (!isAuthConfigured()) return null;
  const hasLogin = (await cookies()).getAll().some(({ name }) => name.startsWith(AUTH_COOKIE.name));
  if (!hasLogin) return null;
  const { data } = await (await authClient()).auth.getClaims();
  return data?.claims.sub ?? null;
}

export interface Invitation {
  userId: string;
  /** Works once. The admin passes it on, so the shop needs no mail server. */
  path: string;
}

export async function inviteUser(email: string): Promise<Invitation> {
  return createLink("invite", email);
}

/** For somebody who lost their password or let the invitation expire. */
export async function renewLink(userId: string): Promise<Invitation> {
  const { data, error } = await adminClient().auth.admin.getUserById(userId);
  if (error || !data.user.email) throw new AppError("not_found", "This login does not exist any more.");
  return createLink("recovery", data.user.email);
}

async function createLink(type: "invite" | "recovery", email: string): Promise<Invitation> {
  const { data, error } = await adminClient().auth.admin.generateLink({ type, email });
  if (error?.code === "email_exists") throw new AppError("conflict", "This email address already has a login.");
  if (error) {
    logError("login.failed", error, { status: error.status, code: error.code });
    throw new AppError("failed", "The login could not be created. Whoever runs this copy finds the reason in its logs.");
  }
  return { userId: data.user.id, path: `/welcome?type=${type}&token=${data.properties.hashed_token}` };
}

export async function deleteUser(userId: string): Promise<void> {
  await adminClient().auth.admin.deleteUser(userId);
}

function adminClient(): SupabaseClient {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) throw new AppError("not_found", "Logins need a Supabase project, and none is connected here.");
  return createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
