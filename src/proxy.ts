import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, SESSION_COOKIE } from "@/session-cookie";

/** Runs before every page and API route: keeps the login fresh, gives demo visitors a session, and sets the security headers. */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const nonce = btoa(crypto.randomUUID());
  const policy = contentSecurityPolicy(nonce);
  const refreshed = await refreshLogin(request);

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", policy);

  // Only a page starts a session, so a script cannot create demo shops by calling the API.
  const isPage = !request.nextUrl.pathname.startsWith("/api/");
  const token = isPage && !request.cookies.has(SESSION_COOKIE) ? newToken() : null;
  if (token) request.cookies.set(SESSION_COOKIE, token);
  headers.set("cookie", request.cookies.toString());

  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  response.headers.set("x-content-type-options", "nosniff");
  response.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  response.headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  if (token) {
    const isSecure = (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol).startsWith("https");
    response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: isSecure, path: "/", maxAge: 60 * 60 * 24 * 30 });
  }
  for (const { name, value, options } of refreshed.cookies) response.cookies.set(name, value, options);
  // Without these a CDN could store one person's new login and hand it to the next.
  for (const [name, value] of Object.entries(refreshed.headers)) response.headers.set(name, value);
  return response;
}

type Refreshed = { cookies: { name: string; value: string; options: object }[]; headers: Record<string, string> };

async function refreshLogin(request: NextRequest): Promise<Refreshed> {
  const refreshed: Refreshed = { cookies: [], headers: {} };
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env;
  if (!url || !key || !request.cookies.getAll().some(({ name }) => name.startsWith(AUTH_COOKIE.name))) return refreshed;
  const client = createServerClient(url, key, {
    cookieOptions: AUTH_COOKIE,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(changed, headers) {
        for (const { name, value } of changed) request.cookies.set(name, value);
        refreshed.cookies = changed;
        refreshed.headers = headers;
      },
    },
  });
  await client.auth.getClaims();
  return refreshed;
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

function contentSecurityPolicy(nonce: string): string {
  const isDevelopment = process.env.NODE_ENV === "development";
  const supabase = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL) : null;
  const realtime = supabase ? ` ${supabase.protocol === "https:" ? "wss" : "ws"}://${supabase.host}` : "";
  return [
    "default-src 'self'",
    // React needs eval in development only, for readable error traces.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ""}`,
    // Chart bars and dragged cards get their size and place from style attributes.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${realtime}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export const config = { matcher: ["/((?!_next/static|_next/image|api/webhooks|icon.svg|favicon.ico).*)"] };
