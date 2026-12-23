import { z } from "zod";
import type { Channel } from "@/domain/types";
import { callGraph, GraphError, type MetaCredentials } from "./graph";

export interface FoundAccount {
  channel: Channel;
  /** The id Meta puts in every webhook of this account. */
  externalId: string;
  name: string;
}

const number = z.object({ display_phone_number: z.string(), verified_name: z.string().optional() });
const page = z.object({ id: z.string(), name: z.string(), instagram_business_account: z.object({ id: z.string(), username: z.string().optional() }).optional() });

/**
 * Asks Meta what the credentials open, and has it send that account's messages to the shop's app.
 * Reading the account proves that the shop may use it, so nobody can claim the number of somebody else.
 */
export async function connectWhatsApp(credentials: MetaCredentials, ids: { phoneNumberId: string; businessId: string }, request?: typeof fetch): Promise<FoundAccount> {
  const found = read(number, await callGraph(`${ids.phoneNumberId}?fields=display_phone_number,verified_name`, credentials, undefined, request));
  await callGraph(`${ids.businessId}/subscribed_apps`, credentials, {}, request);
  return { channel: "whatsapp", externalId: ids.phoneNumberId, name: [found.verified_name, found.display_phone_number].filter(Boolean).join(", ") };
}

/** One page token opens Messenger, and Instagram when an account is linked to the page. */
export async function connectPage(credentials: MetaCredentials, request?: typeof fetch): Promise<FoundAccount[]> {
  const found = read(page, await callGraph("me?fields=id,name,instagram_business_account{id,username}", credentials, undefined, request));
  await callGraph("me/subscribed_apps", credentials, { subscribed_fields: "messages,feed" }, request);
  const { instagram_business_account: instagram } = found;
  return [
    { channel: "messenger", externalId: found.id, name: found.name },
    ...(instagram ? [{ channel: "instagram" as const, externalId: instagram.id, name: instagram.username ? `@${instagram.username}` : found.name }] : []),
  ];
}

function read<Schema extends z.ZodType>(schema: Schema, answer: unknown): z.infer<Schema> {
  const parsed = schema.safeParse(answer);
  if (!parsed.success) throw new GraphError("Meta knows these credentials, but they belong to something else. Check that you copied the right token and id.");
  return parsed.data;
}
