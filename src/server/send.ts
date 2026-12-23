import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { GraphError } from "@/channels/graph";
import type { OutgoingMessage } from "@/channels/sender";
import { planFollowUp, type FollowUpPlan } from "@/domain/follow-up";
import { nextStage } from "@/domain/lead";
import type { Author, MessageKind } from "@/domain/types";
import { canSend, type SendDecision } from "@/domain/window";
import { db, type Transaction } from "./db/client";
import { accounts, bookings, contacts, conversations, messages } from "./db/schema";
import { senderFor, SIMULATED, type Route } from "./route";
import { log, logError } from "./log";
import { readShop, shopNow, touch } from "./workspace";

export type Conversation = typeof conversations.$inferSelect;

export async function lockConversation(tx: Transaction, workspaceId: string, conversationId: string): Promise<Conversation | null> {
  const [row] = await tx
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.workspaceId, workspaceId)))
    .for("update");
  return row ?? null;
}

interface Draft {
  workspaceId: string;
  conversationId: string;
  author: Exclude<Author, "customer">;
  personId?: string;
  kind?: Exclude<MessageKind, "private_reply">;
  body: string;
  template?: { name: string; parameters: string[] };
  /** Set by the assistant: the turn its reply was written for. */
  turn?: number;
  /** Only sent while it is still due, so two workers cannot both send it. */
  isFollowUp?: boolean;
  /** More changes to the conversation in the same transaction. */
  also?: Partial<typeof conversations.$inferInsert>;
}

export type SendResult = { sent: true } | { sent: false; stale: true } | { sent: false; stale: false; decision: Extract<SendDecision, { allowed: false }> };

/**
 * The only way a message leaves in a running conversation. The row lock makes "is this still allowed?" and
 * "write it down" one step, so a reply cannot slip out after a person has taken the chat over.
 * It is stored before it is sent: a crash in between leaves a visible `queued` message, never a silent double.
 */
export async function sendMessage(draft: Draft): Promise<SendResult> {
  const { workspaceId, conversationId, author, kind = "text", body } = draft;
  const prepared = await db().transaction(async (tx) => {
    const conversation = await lockConversation(tx, workspaceId, conversationId);
    if (!conversation) throw new Error("No such conversation");
    if (draft.turn !== undefined && (draft.turn !== conversation.turn || conversation.handler !== "ai")) return "stale" as const;

    const now = await shopNow(tx, workspaceId);
    if (draft.isFollowUp && (!conversation.nextFollowUpAt || conversation.nextFollowUpAt > now)) return "stale" as const;
    const decision = canSend(conversation, author === "person" ? "person" : "machine", kind, now);
    if (!decision.allowed) return decision;

    const [target] = await tx
      .select({ to: contacts.externalId, accountId: accounts.externalId, transport: accounts.transport, credentials: accounts.credentials })
      .from(contacts)
      .leftJoin(accounts, and(eq(accounts.workspaceId, contacts.workspaceId), eq(accounts.channel, contacts.channel)))
      .where(eq(contacts.id, conversation.contactId));
    if (!target) throw new Error("The conversation has no contact");
    const { transport, credentials, accountId } = target;
    const route: Route | null = conversation.isTest ? SIMULATED : transport && { workspaceId, transport, credentials };
    if (!route) return { allowed: false, code: "window_closed", reason: "This channel is not connected any more." } as const;

    const [message] = await tx
      .insert(messages)
      .values({ workspaceId, conversationId, author, personId: draft.personId, kind, body, isFollowUp: draft.isFollowUp, status: "queued", createdAt: now })
      .returning({ id: messages.id });
    await recordOutbound(tx, { ...conversation, ...draft.also }, { body, at: now, change: draft.also });
    if (!message) throw new Error("The message was not stored");
    return { allowed: true, messageId: message.id, channel: conversation.channel, tag: decision.tag, to: target.to, accountId: accountId ?? "", route } as const;
  });
  if (prepared === "stale") return { sent: false, stale: true };
  if (!prepared.allowed) return { sent: false, stale: false, decision: prepared };

  const { messageId, route, channel, accountId, to, tag } = prepared;
  const outgoing: OutgoingMessage = draft.template
    ? { kind: "template", channel, accountId, to, template: draft.template.name, parameters: draft.template.parameters }
    : { kind: "text", channel, accountId, to, text: body, tag };
  await handOver(workspaceId, messageId, route, outgoing);
  return { sent: true };
}

/** Passes a stored message to Meta and writes down how that went. */
export async function handOver(workspaceId: string, messageId: string, route: Route, outgoing: OutgoingMessage): Promise<string | undefined> {
  const { transport } = route;
  try {
    const { id, recipientId } = await senderFor(route, outgoing.channel).send(outgoing);
    // The demo's phone is on screen, so its messages count as read at once.
    await db()
      .update(messages)
      .set({ externalId: id, status: transport === "simulated" ? "read" : "sent" })
      .where(eq(messages.id, messageId));
    log("info", "message.sent", { workspaceId, channel: outgoing.channel, kind: outgoing.kind, transport });
    return recipientId;
  } catch (error) {
    if (!(error instanceof GraphError)) logError("message.failed", error, { workspaceId });
    await db()
      .update(messages)
      .set({ status: "failed", error: error instanceof GraphError ? error.message : "Sending failed." })
      .where(eq(messages.id, messageId));
    return undefined;
  } finally {
    await touch(db(), workspaceId);
  }
}

/** Updates everything that depends on our side having written last. */
async function recordOutbound(tx: Transaction, conversation: Conversation, { body, at, change }: { body: string; at: Date; change?: Draft["also"] }): Promise<void> {
  const stage = nextStage(conversation.stage, { type: "answered" });
  const plan = await planFor(tx, { ...conversation, stage, lastOutboundAt: at });
  await tx
    .update(conversations)
    .set({
      ...change,
      stage,
      ...(stage !== conversation.stage && { stageChangedAt: at }),
      lastOutboundAt: at,
      lastMessageAt: at,
      lastMessageText: body,
      nextFollowUpAt: plan.at,
    })
    .where(eq(conversations.id, conversation.id));
  await touch(tx, conversation.workspaceId);
}

export async function planFor(tx: Transaction | ReturnType<typeof db>, conversation: Conversation): Promise<FollowUpPlan> {
  if (conversation.isTest) return { at: null, reason: "This is a test chat." };
  const [extra] = await tx
    .select({ optedOutAt: contacts.optedOutAt, hasBooking: sql<boolean>`exists (select from ${bookings} where ${bookings.conversationId} = ${conversation.id})` })
    .from(contacts)
    .where(eq(contacts.id, conversation.contactId));
  const { profile } = await readShop(tx, conversation.workspaceId);
  return planFollowUp({ ...conversation, isOptedOut: Boolean(extra?.optedOutAt), hasBooking: extra?.hasBooking ?? false }, profile.timeZone);
}

/** Recomputes the follow-up after a change that is not a message, such as a new stage or owner. */
export async function replan(tx: Transaction, workspaceId: string, conversationId: string): Promise<void> {
  const conversation = await lockConversation(tx, workspaceId, conversationId);
  if (!conversation) return;
  const plan = await planFor(tx, conversation);
  await tx.update(conversations).set({ nextFollowUpAt: plan.at }).where(eq(conversations.id, conversationId));
  await touch(tx, workspaceId);
}
