import "server-only";
import { and, eq } from "drizzle-orm";
import { SCRIPTS } from "@/agent/scripts";
import type { ChannelEvent } from "@/channels/events";
import { newExternalId, toWebhook } from "@/channels/meta-write";
import { sign } from "@/channels/signature";
import { db } from "./db/client";
import { accounts, posts } from "./db/schema";
import { SIMULATOR_SECRET } from "./env";
import { AppError } from "./errors";
import type { Member } from "./session";
import { acceptWebhook } from "./webhooks";
import { shopNow } from "./workspace";

/**
 * The demo's customer writes. This builds the body Meta would send, signs it and puts it through the
 * same door as a real webhook, so the demo exercises the real code from the signature check on.
 */
export async function writeAsCustomer(member: Member, scriptId: string, text: string | null): Promise<void> {
  if (!member.isDemo) throw new AppError("not_allowed", "Only the demo has a phone.");
  const script = SCRIPTS.find(({ id }) => id === scriptId);
  if (!script) throw new AppError("not_found", "There is no such customer.");
  const { channel, customer, comment } = script;
  const { workspaceId } = member;
  const [account] = await db()
    .select({ externalId: accounts.externalId })
    .from(accounts)
    .where(and(eq(accounts.workspaceId, workspaceId), eq(accounts.channel, channel)));
  if (!account) throw new Error("The demo has no account on this channel");

  const base = { channel, accountId: account.externalId, externalId: newExternalId(channel), from: { id: customer.externalId, name: customer.name } };
  let event: ChannelEvent;
  if (text !== null) event = { ...base, type: "message", text };
  else {
    const [post] = await db()
      .select({ externalId: posts.externalId })
      .from(posts)
      .where(and(eq(posts.workspaceId, workspaceId), eq(posts.sku, comment?.sku ?? "")));
    if (!comment || !post) throw new AppError("invalid", "This customer starts with a message, not a comment.");
    event = { ...base, type: "comment", postId: post.externalId, text: comment.text };
  }
  const body = JSON.stringify(toWebhook(event, await shopNow(db(), workspaceId)));
  const { accepted } = await acceptWebhook(body, sign(body, SIMULATOR_SECRET));
  if (!accepted) throw new Error("The simulator's own webhook was not accepted");
}
