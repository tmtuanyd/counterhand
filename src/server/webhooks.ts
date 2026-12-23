import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { summarise, type ChannelEvent } from "@/channels/events";
import { parseWebhook } from "@/channels/meta-parse";
import { isSignedByMeta } from "@/channels/signature";
import { matchesRule, privateReply, publicReply } from "@/domain/comment-rule";
import { isOptOut } from "@/domain/follow-up";
import { nextStage } from "@/domain/lead";
import { canReplyPrivately } from "@/domain/window";
import { respond } from "./assistant";
import { db, type Transaction } from "./db/client";
import { accounts, activity, commentRules, comments, contacts, conversations, messages, posts, products, webhookEvents } from "./db/schema";
import { env, SIMULATOR_SECRET } from "./env";
import { logError } from "./log";
import { openCredentials, senderFor } from "./route";
import { handOver } from "./send";
import { readShop, shopNow, touch } from "./workspace";

const MAX_ATTEMPTS = 3;
export const SWITCHED_OFF = { handler: "waiting", handoverReason: "The assistant is switched off on this channel." } as const;

export interface Accepted {
  accepted: boolean;
  /** The shops that have work to do now. */
  workspaceIds: string[];
}

type Account = typeof accounts.$inferSelect;
const REFUSED: Accepted = { accepted: false, workspaceIds: [] };

/**
 * Checks and stores a webhook of the Meta app from the environment, or of the demo's phone. Meta wants an answer
 * within 5 seconds and repeats what it does not get answered, so nothing slow happens here.
 */
export async function acceptWebhook(rawBody: string, signature: string | null): Promise<Accepted> {
  const isFromMeta = env.META_APP_SECRET !== undefined && isSignedByMeta(rawBody, signature, env.META_APP_SECRET);
  const isFromSimulator = !isFromMeta && isSignedByMeta(rawBody, signature, SIMULATOR_SECRET);
  if (!isFromMeta && !isFromSimulator) return REFUSED;
  const events = parseWebhook(JSON.parse(rawBody));
  const ids = [...new Set(events.map(({ accountId }) => accountId))];
  const known = await db()
    .select()
    .from(accounts)
    // A shop with its own Meta app has its own address, and only its own secret counts there.
    .where(and(inArray(accounts.externalId, ids), eq(accounts.transport, isFromMeta ? "meta" : "simulated"), or(isNull(accounts.credentials), eq(accounts.isSharedApp, true))));
  return store(events, known);
}

/** The same for a shop with its own Meta app. Its secret opens its own accounts and no others. */
export async function acceptShopWebhook(workspaceId: string, rawBody: string, signature: string | null): Promise<Accepted> {
  const connected = await db()
    .select()
    .from(accounts)
    .where(and(eq(accounts.workspaceId, workspaceId), isNotNull(accounts.credentials), eq(accounts.isSharedApp, false)));
  const signed = connected.filter(({ credentials }) => {
    const secret = credentials && openCredentials(workspaceId, credentials).appSecret;
    return secret && isSignedByMeta(rawBody, signature, secret);
  });
  return signed.length > 0 ? store(parseWebhook(JSON.parse(rawBody)), signed) : REFUSED;
}

async function store(events: ChannelEvent[], known: Account[]): Promise<Accepted> {
  const rows = await Promise.all(
    events.flatMap((event) => {
      const account = known.find(({ externalId, channel }) => externalId === event.accountId && channel === event.channel);
      return account ? [toRow(account.workspaceId, event)] : [];
    }),
  );
  if (rows.length > 0) await db().insert(webhookEvents).values(rows);
  return { accepted: true, workspaceIds: [...new Set(rows.map(({ workspaceId }) => workspaceId))] };
}

async function toRow(workspaceId: string, event: ChannelEvent) {
  return { workspaceId, channel: event.channel, summary: summarise(event), event, receivedAt: await shopNow(db(), workspaceId) };
}

type FollowOn = { type: "respond"; conversationId: string } | { type: "answer_comment"; commentId: string } | null;

/** Handles what is waiting, in the order it arrived. Safe to call from several places at once. */
export async function handleWebhooks(workspaceId: string): Promise<void> {
  while (true) {
    const handled = await handleNext(workspaceId);
    if (!handled) return;
    // Outside the transaction: both talk to other systems and can take seconds.
    if (handled.next?.type === "respond") await respond(workspaceId, handled.next.conversationId);
    if (handled.next?.type === "answer_comment") await answerComment(workspaceId, handled.next.commentId);
  }
}

async function handleNext(workspaceId: string): Promise<{ next: FollowOn } | null> {
  let eventId: string | undefined;
  try {
    return await db().transaction(async (tx) => {
      // One worker per workspace: two messages of one customer must not overtake each other.
      // Waiting is short, and skipping would leave an event behind that arrived just after the other one looked.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}, 1))`);
      const [row] = await tx
        .select()
        .from(webhookEvents)
        .where(and(eq(webhookEvents.workspaceId, workspaceId), isNull(webhookEvents.handledAt), lt(webhookEvents.attempts, MAX_ATTEMPTS)))
        .orderBy(asc(webhookEvents.seq))
        .limit(1);
      if (!row) return null;
      eventId = row.id;
      const event = row.event as ChannelEvent;
      const next = await apply(tx, workspaceId, event, row.receivedAt);
      const summary = summarise(await withStoredName(tx, workspaceId, event));
      await tx.update(webhookEvents).set({ handledAt: row.receivedAt, summary }).where(eq(webhookEvents.id, row.id));
      await touch(tx, workspaceId);
      return { next };
    });
  } catch (error) {
    logError("webhook.failed", error, { workspaceId, eventId });
    if (!eventId) throw error;
    // After three attempts the event stays in the log with its error, and the ones behind it go on.
    await db()
      .update(webhookEvents)
      .set({ attempts: sql`${webhookEvents.attempts} + 1`, error: error instanceof Error ? error.message.slice(0, 300) : "unknown" })
      .where(eq(webhookEvents.id, eventId));
    return { next: null };
  }
}

async function apply(tx: Transaction, workspaceId: string, event: ChannelEvent, at: Date): Promise<FollowOn> {
  switch (event.type) {
    case "message":
      return applyMessage(tx, workspaceId, event, at);
    case "comment":
      return applyComment(tx, workspaceId, event, at);
    case "status":
      return applyStatus(tx, workspaceId, event);
  }
}

/** Writes a customer's message down and decides whether the assistant should answer. A test comes from the team, not from Meta. */
export async function applyMessage(tx: Transaction, workspaceId: string, event: Extract<ChannelEvent, { type: "message" }>, at: Date, { isTest = false } = {}): Promise<FollowOn> {
  const { channel, externalId, from, text } = event;
  const contact = await upsertContact(tx, workspaceId, { channel, externalId: from.id, name: from.name });
  const conversation = await upsertConversation(tx, { workspaceId, contactId: contact.id, channel, at, isTest });
  const inserted = await tx
    .insert(messages)
    .values({ workspaceId, conversationId: conversation.id, author: "customer", body: text, externalId, status: "received", createdAt: at })
    .onConflictDoNothing()
    .returning({ id: messages.id });
  // Meta delivered this message before.
  if (inserted.length === 0) return null;

  const { isAiEnabled } = conversation;
  const isSwitchedOff = conversation.handler === "ai" && !isAiEnabled;
  const wantsOut = isOptOut(text);
  if (wantsOut !== Boolean(contact.optedOutAt)) await tx.update(contacts).set({ optedOutAt: wantsOut ? at : null }).where(eq(contacts.id, contact.id));
  if (wantsOut) await tx.insert(activity).values({ workspaceId, conversationId: conversation.id, actor: contact.name, text: "asked not to be messaged", createdAt: at });
  await tx
    .update(conversations)
    .set({
      turn: sql`${conversations.turn} + 1`,
      isUnread: true,
      lastInboundAt: at,
      lastMessageAt: at,
      lastMessageText: text,
      followUpsSent: 0,
      nextFollowUpAt: null,
      ...(isSwitchedOff && SWITCHED_OFF),
    })
    .where(eq(conversations.id, conversation.id));
  return conversation.handler === "ai" && isAiEnabled && !wantsOut ? { type: "respond", conversationId: conversation.id } : null;
}

async function applyStatus(tx: Transaction, workspaceId: string, event: Extract<ChannelEvent, { type: "status" }>): Promise<null> {
  // Statuses can arrive out of order. "read" must not go back to "delivered".
  const earlier = { sent: ["queued"], delivered: ["queued", "sent"], read: ["queued", "sent", "delivered"], failed: ["queued", "sent"] } as const;
  await tx
    .update(messages)
    .set({ status: event.status, error: event.error })
    .where(and(eq(messages.workspaceId, workspaceId), eq(messages.externalId, event.externalId), inArray(messages.status, [...earlier[event.status]])));
  return null;
}

async function applyComment(tx: Transaction, workspaceId: string, event: Extract<ChannelEvent, { type: "comment" }>, at: Date): Promise<FollowOn> {
  const { channel, externalId, from, postId, text } = event;
  const [comment] = await tx
    .insert(comments)
    .values({ workspaceId, channel, postId, externalId, authorExternalId: from.id, authorName: from.name ?? "Someone", body: text, createdAt: at })
    .onConflictDoNothing()
    .returning({ id: comments.id });
  return comment ? { type: "answer_comment", commentId: comment.id } : null;
}

/** Answers a comment that matches the shop's rule: a short public reply, and the details in one private message. */
async function answerComment(workspaceId: string, commentId: string): Promise<void> {
  const prepared = await db().transaction(async (tx) => {
    const [comment] = await tx.select().from(comments).where(eq(comments.id, commentId)).for("update");
    const [rule] = await tx.select().from(commentRules).where(eq(commentRules.workspaceId, workspaceId));
    if (!comment || !rule || !matchesRule(comment.body, rule)) return null;
    const { profile, now } = await readShop(tx, workspaceId);
    if (!canReplyPrivately({ createdAt: comment.createdAt, alreadyReplied: comment.privateReplyAt !== null }, now)) return null;
    const [product] = await tx
      .select({ sku: products.sku, name: products.name, price: products.price, stock: products.stock })
      .from(posts)
      .innerJoin(products, and(eq(products.workspaceId, posts.workspaceId), eq(products.sku, posts.sku), eq(products.isArchived, false)))
      .where(and(eq(posts.workspaceId, workspaceId), eq(posts.externalId, comment.postId)));
    const [account] = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.workspaceId, workspaceId), eq(accounts.channel, comment.channel)));
    if (!product || !account) return null;

    const { channel, authorExternalId, authorName } = comment;
    const firstName = authorName.split(/[ ._]/)[0] ?? authorName;
    const body = privateReply(firstName, product, profile.currency);
    const contact = await upsertContact(tx, workspaceId, { channel, externalId: authorExternalId, name: authorName });
    const conversation = await upsertConversation(tx, { workspaceId, contactId: contact.id, channel, at: now, sku: product.sku });
    const [message] = await tx
      .insert(messages)
      .values({ workspaceId, conversationId: conversation.id, author: "automation", kind: "private_reply", body, status: "queued", createdAt: now })
      .returning({ id: messages.id });
    const stage = nextStage(conversation.stage, { type: "answered" });
    await tx
      .update(conversations)
      .set({ lastOutboundAt: now, lastMessageAt: now, lastMessageText: body, stage, stageChangedAt: now, interestSku: conversation.interestSku ?? product.sku, value: conversation.value ?? product.price })
      .where(eq(conversations.id, conversation.id));
    const reply = publicReply(firstName);
    await tx.update(comments).set({ privateReplyAt: now, conversationId: conversation.id, publicReply: reply }).where(eq(comments.id, commentId));
    await touch(tx, workspaceId);
    if (!message) throw new Error("The message was not stored");
    return { account, comment, contactId: contact.id, messageId: message.id, body, reply };
  });
  if (!prepared) return;

  const { account, comment, contactId, messageId, body, reply } = prepared;
  const target = { channel: comment.channel, accountId: account.externalId, commentId: comment.externalId };
  const recipientId = await handOver(workspaceId, messageId, account, { kind: "private_reply", ...target, text: body });
  if (recipientId) await adoptChatId(contactId, recipientId);
  try {
    await senderFor(account, comment.channel).send({ kind: "public_reply", ...target, text: reply });
  } catch (error) {
    logError("comment.public_reply_failed", error, { workspaceId });
  }
}

/**
 * On Facebook a comment and a chat know the same person by different ids. Somebody who wrote to the
 * page before already has a contact with the chat's id. Then both stay, and answers arrive in the older chat.
 */
async function adoptChatId(contactId: string, recipientId: string): Promise<void> {
  const other = alias(contacts, "other");
  await db()
    .update(contacts)
    .set({ externalId: recipientId })
    .where(
      and(
        eq(contacts.id, contactId),
        notExists(
          db()
            .select({ id: other.id })
            .from(other)
            .where(and(eq(other.workspaceId, contacts.workspaceId), eq(other.channel, contacts.channel), eq(other.externalId, recipientId))),
        ),
      ),
    );
}

async function upsertContact(tx: Transaction, workspaceId: string, person: { channel: typeof contacts.$inferSelect.channel; externalId: string; name: string | null }) {
  const { channel, externalId, name } = person;
  const [contact] = await tx
    .insert(contacts)
    .values({ workspaceId, channel, externalId, name: name ?? "Unknown" })
    // Instagram and Messenger send no name with a message. Keep the one we have.
    .onConflictDoUpdate({ target: [contacts.workspaceId, contacts.channel, contacts.externalId], set: { name: name ?? sql`${contacts.name}` } })
    .returning();
  if (!contact) throw new Error("The contact was not stored");
  return contact;
}

/** Instagram and Messenger send no name with a message, but the contact may have one from an earlier comment. */
async function withStoredName(tx: Transaction, workspaceId: string, event: ChannelEvent): Promise<ChannelEvent> {
  if (event.type === "status" || event.from.name !== null) return event;
  const [contact] = await tx
    .select({ name: contacts.name })
    .from(contacts)
    .where(and(eq(contacts.workspaceId, workspaceId), eq(contacts.channel, event.channel), eq(contacts.externalId, event.from.id)));
  return { ...event, from: { ...event.from, name: contact?.name ?? null } };
}

async function upsertConversation(tx: Transaction, start: { workspaceId: string; contactId: string; channel: typeof conversations.$inferSelect.channel; at: Date; sku?: string; isTest?: boolean }) {
  const { workspaceId, contactId, channel, at, sku, isTest = false } = start;
  const [account] = await tx
    .select({ isAiEnabled: accounts.isAiEnabled })
    .from(accounts)
    .where(and(eq(accounts.workspaceId, workspaceId), eq(accounts.channel, channel)));
  const isAiEnabled = isTest || (account?.isAiEnabled ?? false);
  await tx
    .insert(conversations)
    .values({
      workspaceId,
      contactId,
      channel,
      openedFromSku: sku,
      isTest,
      createdAt: at,
      lastMessageAt: at,
      stageChangedAt: at,
      ...(!isAiEnabled && SWITCHED_OFF),
    })
    .onConflictDoNothing();
  const [conversation] = await tx.select().from(conversations).where(eq(conversations.contactId, contactId)).for("update");
  if (!conversation) throw new Error("The conversation was not stored");
  return { ...conversation, isAiEnabled };
}
