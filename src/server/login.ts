import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { connectPage, connectWhatsApp } from "@/channels/connect";
import { exchangeCode, findMissing, listShared, loginUrl, makeLasting, readPageToken, registerNumber, type LoginKind, type MetaApp, type Shared } from "@/channels/login";
import { canChangeSettings } from "@/domain/permissions";
import { ask, saveAccounts } from "./connections";
import { db } from "./db/client";
import { env } from "./env";
import { AppError } from "./errors";
import type { Member } from "./session";
import { canKeepSecrets, pinFor, seal, unseal } from "./vault";
import { touch } from "./workspace";

/** Holds a sealed ticket: how far somebody has come with connecting an account. */
export const LOGIN_COOKIE = "counterhand_connect";
export const LOGIN_SECONDS = 15 * 60;

const kind = z.enum(["whatsapp", "page"]);
const ticketSchema = z.object({
  until: z.number(),
  step: z.discriminatedUnion("type", [
    z.object({ type: z.literal("at_facebook"), kind, state: z.string() }),
    z.object({ type: z.literal("choosing"), kind, token: z.string() }),
    z.object({ type: z.literal("failed"), kind, reason: z.string() }),
  ]),
});
export type LoginStep = z.infer<typeof ticketSchema>["step"];
export const readKind = (value: unknown): LoginKind | null => kind.safeParse(value).data ?? null;

const configIdOf = (wanted: LoginKind) => (wanted === "whatsapp" ? env.META_WHATSAPP_CONFIG_ID : env.META_PAGE_CONFIG_ID);

/** Signing in with Facebook needs a Meta app that belongs to whoever runs this copy. */
export const hasLogin = (wanted: LoginKind) => Boolean(env.META_APP_ID && env.META_APP_SECRET && configIdOf(wanted) && canKeepSecrets());

function setupFor(wanted: LoginKind): { app: MetaApp; configId: string } {
  const configId = configIdOf(wanted);
  if (!env.META_APP_ID || !env.META_APP_SECRET || !configId) throw new AppError("not_found", "Signing in with Facebook is not set up here.");
  return { app: { id: env.META_APP_ID, secret: env.META_APP_SECRET }, configId };
}

function requireOwner(member: Member): void {
  if (member.isDemo || !canChangeSettings(member)) throw new AppError("not_allowed", "Only an admin of a real shop can connect accounts.");
}

/** Bound to one person in one shop, so a ticket carried to another browser opens nothing. */
const holder = ({ workspaceId, id }: Member) => `${workspaceId}:login:${id}`;
const write = (member: Member, step: LoginStep) => seal(JSON.stringify({ until: Date.now() + LOGIN_SECONDS * 1000, step }), holder(member));

export function readTicket(member: Member, ticket: string | undefined): LoginStep | null {
  try {
    const { until, step } = ticketSchema.parse(JSON.parse(unseal(ticket ?? "", holder(member))));
    return until > Date.now() ? step : null;
  } catch {
    return null;
  }
}

const redirectUri = (origin: string) => `${origin}/api/connect/done`;

export function startLogin(member: Member, wanted: LoginKind, origin: string): { url: string; ticket: string } {
  requireOwner(member);
  const { app, configId } = setupFor(wanted);
  const state = randomBytes(24).toString("base64url");
  return { url: loginUrl(app.id, { kind: wanted, configId, redirectUri: redirectUri(origin), state }), ticket: write(member, { type: "at_facebook", kind: wanted, state }) };
}

/** Back from Facebook. Returns the next ticket, or null when the account is connected. */
export async function finishLogin(member: Member, ticket: string | undefined, answer: { code: string | null; state: string | null }, origin: string): Promise<string | null> {
  requireOwner(member);
  const step = readTicket(member, ticket);
  if (step?.type !== "at_facebook") return write(member, { type: "failed", kind: step?.kind ?? "whatsapp", reason: "This sign-in took too long, or was started in another window." });
  const { kind: wanted, state } = step;
  const fail = (reason: string) => write(member, { type: "failed", kind: wanted, reason });
  // Without this check, somebody else's sign-in could be slipped into this shop.
  if (answer.state !== state) return fail("This answer does not belong to your sign-in.");
  if (!answer.code) return fail("The Facebook window was closed before anything was shared.");
  const { code } = answer;
  const { app } = setupFor(wanted);
  try {
    const token = await ask(async () => {
      const first = await exchangeCode(app, code, redirectUri(origin));
      return wanted === "page" ? makeLasting(app, first) : first;
    });
    const missing = await ask(() => findMissing(app, wanted, token));
    if (missing.length > 0) return fail(`Facebook did not give these permissions: ${missing.join(", ")}. Leave all of them switched on. If you were not asked, they are missing in the app's configuration.`);
    const shared = await ask(() => listShared(app, wanted, token));
    const [only] = shared;
    if (!only) return fail(wanted === "whatsapp" ? "No WhatsApp number was shared. Add one in the Facebook window, then try again." : "The permissions are fine, but no page came with them. Try again, choose “Edit previous settings” in the Facebook window and tick your page. If none is listed there, create a page on Facebook first.");
    if (shared.length > 1) return write(member, { type: "choosing", kind: wanted, token });
    await connect(member, wanted, token, only);
    return null;
  } catch (error) {
    if (error instanceof AppError) return fail(error.message);
    throw error;
  }
}

export async function listChoices(step: Extract<LoginStep, { type: "choosing" }>): Promise<Shared[]> {
  return ask(() => listShared(setupFor(step.kind).app, step.kind, step.token));
}

export async function chooseAccount(member: Member, ticket: string | undefined, id: string): Promise<void> {
  requireOwner(member);
  const step = readTicket(member, ticket);
  if (step?.type !== "choosing") throw new AppError("conflict", "This sign-in has ended. Start again under Connections.");
  const chosen = (await listChoices(step)).find((shared) => shared.id === id);
  if (!chosen) throw new AppError("not_found", "This account was not shared.");
  await connect(member, step.kind, step.token, chosen);
}

async function connect({ workspaceId }: Member, wanted: LoginKind, token: string, { id, businessId = "" }: Shared): Promise<void> {
  const { app } = setupFor(wanted);
  const appSecret = app.secret;
  if (wanted === "whatsapp") {
    const found = await ask(async () => {
      await registerNumber({ token, appSecret }, id, pinFor(id));
      return connectWhatsApp({ token, appSecret }, { phoneNumberId: id, businessId });
    });
    await saveAccounts(workspaceId, { token }, [found], { isSharedApp: true });
  } else {
    const pageToken = await ask(() => readPageToken({ token, appSecret }, id));
    await saveAccounts(workspaceId, { token: pageToken }, await ask(() => connectPage({ token: pageToken, appSecret })), { isSharedApp: true });
  }
  await touch(db(), workspaceId);
}
