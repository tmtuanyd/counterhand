import "server-only";
import { and, eq, exists, gt, isNull, lt, lte, notExists, or, sql } from "drizzle-orm";
import { followUpText, isGoodHour } from "@/domain/follow-up";
import { canSend } from "@/domain/window";
import { FOLLOW_UP_TEMPLATE } from "@/seed/shop";
import { respond } from "./assistant";
import { deliverNews } from "./automation";
import { db } from "./db/client";
import { accounts, contacts, conversations, products, webhookEvents, workspaces } from "./db/schema";
import { logError } from "./log";
import { sendMessage } from "./send";
import { handleWebhooks } from "./webhooks";
import { shopNow, touch } from "./workspace";

/** How long a message may wait before we assume that the process answering it has died. */
const STALLED_MS = 20_000;

/** Work that no request is taking care of: webhooks left behind, chats without an answer, and follow-ups. */
export async function runDue(workspaceId: string): Promise<void> {
  await handleWebhooks(workspaceId);
  for (const { id } of await stalledChats(workspaceId)) await respond(workspaceId, id);
  await sendFollowUps(workspaceId);
  await deliverNews(workspaceId);
}

/** A cheap look, made on every poll of the demo, which has no scheduler of its own. */
export async function hasDueWork(workspaceId: string): Promise<boolean> {
  const now = await shopNow(db(), workspaceId);
  const [events] = await db()
    .select({ id: webhookEvents.id })
    .from(webhookEvents)
    .where(and(eq(webhookEvents.workspaceId, workspaceId), isNull(webhookEvents.handledAt), lt(webhookEvents.attempts, 3), lt(webhookEvents.receivedAt, new Date(now.getTime() - STALLED_MS))))
    .limit(1);
  if (events) return true;
  if (isGoodHour(now) && (await dueChats(workspaceId, now)).length > 0) return true;
  return (await stalledChats(workspaceId)).length > 0;
}

/** For real shops, on a schedule kept by n8n. */
export async function runDueEverywhere(): Promise<number> {
  const shops = await db().select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.isDemo, false));
  for (const { id } of shops) {
    // One shop's trouble must not stop the others.
    await runDue(id).catch((error: unknown) => logError("due.failed", error, { workspaceId: id }));
  }
  return shops.length;
}

const isAiEnabled = () =>
  exists(
    db()
      .select({ one: sql`1` })
      .from(accounts)
      .where(and(eq(accounts.workspaceId, conversations.workspaceId), eq(accounts.channel, conversations.channel), eq(accounts.isAiEnabled, true))),
  );

async function stalledChats(workspaceId: string): Promise<{ id: string }[]> {
  const now = await shopNow(db(), workspaceId);
  return db()
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        eq(conversations.workspaceId, workspaceId),
        eq(conversations.handler, "ai"),
        lt(conversations.lastInboundAt, new Date(now.getTime() - STALLED_MS)),
        or(isNull(conversations.lastOutboundAt), gt(conversations.lastInboundAt, conversations.lastOutboundAt)),
        or(isNull(conversations.runLeaseUntil), lt(conversations.runLeaseUntil, new Date())),
        isAiEnabled(),
        notExists(
          db()
            .select({ one: sql`1` })
            .from(contacts)
            .where(and(eq(contacts.id, conversations.contactId), sql`${contacts.optedOutAt} is not null`)),
        ),
      ),
    )
    .limit(5);
}

async function dueChats(workspaceId: string, now: Date) {
  return db()
    .select({ chat: conversations, customer: contacts.name, product: products.name })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(products, and(eq(products.workspaceId, conversations.workspaceId), eq(products.sku, conversations.interestSku)))
    .where(and(eq(conversations.workspaceId, workspaceId), eq(conversations.handler, "ai"), lte(conversations.nextFollowUpAt, now), isAiEnabled()))
    .limit(20);
}

async function sendFollowUps(workspaceId: string): Promise<void> {
  const now = await shopNow(db(), workspaceId);
  if (!isGoodHour(now)) return;
  for (const { chat, customer, product } of await dueChats(workspaceId, now)) {
    // The plan was for a free message, but this run may be late. Then only a template is allowed, or nothing.
    const kind = canSend(chat, "machine", "text", now).allowed ? "text" : "template";
    const body = followUpText(kind, customer, product);
    const result = await sendMessage({
      workspaceId,
      conversationId: chat.id,
      author: "automation",
      kind,
      body,
      template: kind === "template" ? { name: FOLLOW_UP_TEMPLATE, parameters: [customer.split(" ")[0] ?? customer, product ?? "bikes"] } : undefined,
      isFollowUp: true,
      also: { followUpsSent: chat.followUpsSent + 1 },
    });
    if (result.sent || result.stale) continue;
    await db().update(conversations).set({ nextFollowUpAt: null }).where(eq(conversations.id, chat.id));
    await touch(db(), workspaceId);
  }
}
