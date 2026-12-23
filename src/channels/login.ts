import { z } from "zod";
import { callGraph, GraphError, VERSION, type MetaCredentials } from "./graph";

/** One sign-in opens WhatsApp, the other a page with its Messenger and Instagram. */
export type LoginKind = "whatsapp" | "page";

export interface MetaApp {
  id: string;
  secret: string;
}

/** A number or a page that somebody shared with the app while signing in. */
export interface Shared {
  id: string;
  name: string;
  /** The WhatsApp business account a number belongs to. */
  businessId?: string;
}

/** Meta's own window for choosing a number. "v4" is the version Meta serves since October 2026. */
const EMBEDDED_SIGNUP = { setup: {}, sessionInfoVersion: "3", version: "v4" };

export function loginUrl(appId: string, { kind, configId, redirectUri, state }: { kind: LoginKind; configId: string; redirectUri: string; state: string }): string {
  const url = new URL(`https://www.facebook.com/${VERSION}/dialog/oauth`);
  url.search = new URLSearchParams({
    client_id: appId,
    config_id: configId,
    redirect_uri: redirectUri,
    state,
    response_type: "code",
    override_default_response_type: "true",
    ...(kind === "whatsapp" && { extras: JSON.stringify(EMBEDDED_SIGNUP) }),
  }).toString();
  return url.href;
}

/** Facebook sends people back with a code. Only the app that asked can turn it into a token, and only once. */
export async function exchangeCode(app: MetaApp, code: string, redirectUri: string): Promise<string> {
  return askForToken({ client_id: app.id, client_secret: app.secret, redirect_uri: redirectUri, code });
}

const tokenAnswer = z.object({ access_token: z.string() });
async function askForToken(query: Record<string, string>): Promise<string> {
  return tokenAnswer.parse(await callGraph(`oauth/access_token?${new URLSearchParams(query)}`, null)).access_token;
}

const inspected = z.object({
  data: z.object({
    app_id: z.string(),
    is_valid: z.boolean(),
    /** 0 means never. */
    expires_at: z.number().optional(),
    scopes: z.array(z.string()).default([]),
    granular_scopes: z.array(z.object({ scope: z.string(), target_ids: z.array(z.string()).optional() })).default([]),
  }),
});

async function inspect(app: MetaApp, token: string) {
  const { data } = inspected.parse(await callGraph(`debug_token?${new URLSearchParams({ input_token: token })}`, { token: `${app.id}|${app.secret}` }));
  if (!data.is_valid || data.app_id !== app.id) throw new GraphError("This sign-in belongs to another app or has ended.");
  return data;
}

/** Page tokens made from a short sign-in end with it. Made from a long one, they stay. */
export async function makeLasting(app: MetaApp, token: string): Promise<string> {
  const { expires_at: end } = await inspect(app, token);
  if (!end) return token;
  return askForToken({ grant_type: "fb_exchange_token", client_id: app.id, client_secret: app.secret, fb_exchange_token: token });
}

const SCOPES: Record<LoginKind, string> = { whatsapp: "whatsapp_business_management", page: "pages_messaging" };
/** Without these there is nothing to list or nothing to send. Others may be missing, for a shop without Instagram. */
const NEEDED: Record<LoginKind, string[]> = {
  whatsapp: ["whatsapp_business_management", "whatsapp_business_messaging"],
  page: ["pages_show_list", "pages_manage_metadata", "pages_messaging"],
};

/** Permissions the person switched off, or that the app's configuration does not ask for. */
export async function findMissing(app: MetaApp, kind: LoginKind, token: string): Promise<string[]> {
  const { scopes } = await inspect(app, token);
  return NEEDED[kind].filter((scope) => !scopes.includes(scope));
}

const list = <Item extends z.ZodType>(item: Item) => z.object({ data: z.array(item) });
const numbers = list(z.object({ id: z.string(), display_phone_number: z.string(), verified_name: z.string().optional() }));
const page = z.object({ id: z.string(), name: z.string() });

/** What the person shared. Meta names the accounts in the token itself. */
export async function listShared(app: MetaApp, kind: LoginKind, token: string): Promise<Shared[]> {
  const credentials = { token, appSecret: app.secret };
  const { granular_scopes: scopes } = await inspect(app, token);
  const ids = scopes.find(({ scope }) => scope === SCOPES[kind])?.target_ids ?? [];
  if (kind === "whatsapp") {
    const perBusiness = await Promise.all(
      ids.map(async (businessId) => {
        const { data } = numbers.parse(await callGraph(`${businessId}/phone_numbers?fields=id,display_phone_number,verified_name&limit=50`, credentials));
        return data.map((number) => ({ id: number.id, businessId, name: [number.verified_name, number.display_phone_number].filter(Boolean).join(", ") }));
      }),
    );
    return perBusiness.flat();
  }
  // Without ids, the person shared every page they have.
  if (ids.length === 0) return list(page).parse(await callGraph("me/accounts?fields=id,name&limit=100", credentials)).data.map(({ id, name }) => ({ id, name }));
  return Promise.all(ids.map(async (id) => page.parse(await callGraph(`${id}?fields=id,name`, credentials))));
}

export async function readPageToken(credentials: MetaCredentials, pageId: string): Promise<string> {
  return tokenAnswer.parse(await callGraph(`${pageId}?fields=access_token`, credentials)).access_token;
}

const numberState = z.object({ status: z.string().optional(), is_on_biz_app: z.boolean().optional() });

/** A new number has to be switched on once. One that already works is left alone, because registering it would end its other use. */
export async function registerNumber(credentials: MetaCredentials, phoneNumberId: string, pin: string): Promise<void> {
  const state = numberState.parse(await callGraph(`${phoneNumberId}?fields=status,is_on_biz_app`, credentials));
  if (state.status === "CONNECTED" || state.is_on_biz_app) return;
  await callGraph(`${phoneNumberId}/register`, credentials, { messaging_product: "whatsapp", pin });
}
