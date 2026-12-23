import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { MODEL } from "@/agent/driver";
import { connectPage, connectWhatsApp, type FoundAccount } from "@/channels/connect";
import { GraphError, type MetaCredentials } from "@/channels/graph";
import { CHANNELS } from "@/domain/types";
import { db } from "./db/client";
import { accounts, workspaces } from "./db/schema";
import { AppError } from "./errors";
import { sealCredentials } from "./route";
import type { Member } from "./session";
import { canKeepSecrets, seal, unseal } from "./vault";
import { touch } from "./workspace";

const secret = z.string().trim().min(10, "This is too short. Copy the whole value.").max(1000);
/** Ids become part of an address at Meta, so nothing but digits may be in them. */
const metaId = z.string().trim().regex(/^\d{5,30}$/, "Meta's ids are digits only. A phone number is not one of them.");

/** What an admin plugs in: the shop's own accounts at Meta and Anthropic. */
export const connectionActions = [
  z.object({ type: z.literal("connect_whatsapp"), phoneNumberId: metaId, businessId: metaId, token: secret, appSecret: secret }),
  z.object({ type: z.literal("connect_page"), token: secret, appSecret: secret }),
  z.object({ type: z.literal("disconnect"), channel: z.enum(CHANNELS) }),
  z.object({ type: z.literal("save_model_key"), key: secret }),
  z.object({ type: z.literal("remove_model_key") }),
] as const;

export type ConnectionAction = z.infer<(typeof connectionActions)[number]>;

export function isConnectionAction(action: { type: string }): action is ConnectionAction {
  return connectionActions.some(({ shape }) => shape.type.value === action.type);
}

export async function changeConnection({ workspaceId, isDemo }: Member, action: ConnectionAction): Promise<void> {
  if (isDemo) throw new AppError("not_allowed", "The demo sends nothing to real people. Connecting accounts needs a shop of your own.");
  switch (action.type) {
    case "connect_whatsapp": {
      const { phoneNumberId, businessId, token, appSecret } = action;
      const credentials = { token, appSecret };
      await saveAccounts(workspaceId, credentials, [await ask(() => connectWhatsApp(credentials, { phoneNumberId, businessId }))]);
      break;
    }
    case "connect_page": {
      const credentials = { token: action.token, appSecret: action.appSecret };
      await saveAccounts(workspaceId, credentials, await ask(() => connectPage(credentials)));
      break;
    }
    case "disconnect":
      await db()
        .delete(accounts)
        .where(and(eq(accounts.workspaceId, workspaceId), eq(accounts.channel, action.channel)));
      break;
    case "save_model_key":
      if (canKeepSecrets()) await checkModelKey(action.key);
      await db().update(workspaces).set({ modelKey: seal(action.key, modelOwner(workspaceId)) }).where(eq(workspaces.id, workspaceId));
      break;
    case "remove_model_key":
      await db().update(workspaces).set({ modelKey: null }).where(eq(workspaces.id, workspaceId));
      break;
  }
  await touch(db(), workspaceId);
}

/** Meta answers in its own words, and those help more than ours: "expired on", "missing permission". */
export async function ask<Result>(call: () => Promise<Result>): Promise<Result> {
  if (!canKeepSecrets()) throw new AppError("not_found", "This copy of Counterhand cannot store keys. Whoever runs it has to set SECRETS_KEY.");
  return call().catch((error: unknown) => {
    throw error instanceof GraphError ? new AppError("invalid", `Meta did not accept this: ${error.message}`) : error;
  });
}

export async function saveAccounts(workspaceId: string, credentials: MetaCredentials, found: FoundAccount[], { isSharedApp = false } = {}): Promise<void> {
  const sealed = sealCredentials(workspaceId, credentials);
  await db().transaction(async (tx) => {
    for (const { channel, externalId, name } of found) {
      const [other] = await tx.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.externalId, externalId), ne(accounts.workspaceId, workspaceId)));
      if (other) throw new AppError("conflict", `${name} is connected to another shop here. Disconnect it there first.`);
      const account = { externalId, name, transport: "meta" as const, credentials: sealed, isSharedApp };
      await tx
        .insert(accounts)
        .values({ workspaceId, channel, ...account })
        .onConflictDoUpdate({ target: [accounts.workspaceId, accounts.channel], set: account });
    }
  });
}

const modelOwner = (workspaceId: string) => `${workspaceId}:model`;

export function openModelKey(workspaceId: string, sealed: string): string {
  return unseal(sealed, modelOwner(workspaceId));
}

/** Reading the model's description costs nothing and shows that the key works and may use this model. */
async function checkModelKey(apiKey: string): Promise<void> {
  try {
    await new Anthropic({ apiKey, maxRetries: 1, timeout: 10_000 }).models.retrieve(MODEL);
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new AppError("invalid", "Anthropic does not know this key. Copy it again, or create a new one.");
    if (error instanceof Anthropic.NotFoundError || error instanceof Anthropic.PermissionDeniedError) throw new AppError("invalid", `This key may not use ${MODEL}.`);
    throw new AppError("failed", "Anthropic could not be reached. The key was not saved. Please try again.");
  }
}
