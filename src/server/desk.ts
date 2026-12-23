import "server-only";
import { and, eq, gt, gte, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { followUp } from "@/domain/follow-up";
import { canChangeSettings, canWorkOn } from "@/domain/permissions";
import { CHANNELS, ROLES, STAGES } from "@/domain/types";
import { canSend } from "@/domain/window";
import { respond } from "./assistant";
import { announce } from "./automation";
import { catalogueActions, changeCatalogue, isCatalogueAction } from "./catalogue";
import { changeConnection, connectionActions, isConnectionAction } from "./connections";
import { db, type Transaction } from "./db/client";
import { accounts, activity, commentRules, contacts, conversations, orders, people, products } from "./db/schema";
import { AppError } from "./errors";
import { lockConversation, replan, sendMessage, type Conversation } from "./send";
import type { Member } from "./session";
import { deleteUser, inviteUser, renewLink } from "./supabase";
import { clearTest, writeAsTest } from "./trial";
import { SWITCHED_OFF } from "./webhooks";
import { readShop, shopNow, touch } from "./workspace";

const chat = { conversationId: z.uuid() };

/** Everything the team can do. One list, so permissions and limits sit next to each other. */
export const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("take_over"), ...chat }),
  z.object({ type: z.literal("return_to_ai"), ...chat }),
  z.object({ type: z.literal("assign"), ...chat, personId: z.uuid() }),
  z.object({ type: z.literal("reply"), ...chat, text: z.string().trim().min(1).max(2000) }),
  z.object({ type: z.literal("send_template"), ...chat }),
  z.object({ type: z.literal("set_stage"), ...chat, stage: z.enum(STAGES) }),
  z.object({ type: z.literal("confirm_order"), ...chat }),
  z.object({ type: z.literal("mark_read"), ...chat }),
  z.object({ type: z.literal("set_ai"), channel: z.enum(CHANNELS), isEnabled: z.boolean() }),
  z.object({ type: z.literal("write_as_test"), text: z.string().trim().min(1).max(500) }),
  z.object({ type: z.literal("clear_test") }),
  ...catalogueActions,
  ...connectionActions,
  z.object({ type: z.literal("set_comment_rule"), keywords: z.array(z.string().trim().min(1).max(40)).min(1).max(20), isEnabled: z.boolean() }),
  z.object({ type: z.literal("add_person"), name: z.string().trim().min(1).max(60), email: z.email(), role: z.enum(ROLES) }),
  z.object({ type: z.literal("new_link"), personId: z.uuid() }),
]);
export type DeskAction = z.infer<typeof actionSchema>;
type Action<Type extends DeskAction["type"]> = Extract<DeskAction, { type: Type }>;

/** What the browser needs beyond "done". `answerNext` names a chat the assistant should answer after the request. */
export interface ActionResult {
  answerNext?: string;
  /** A chat to open now. */
  chatId?: string;
  link?: string;
}

export async function act(member: Member, action: DeskAction): Promise<ActionResult> {
  switch (action.type) {
    case "take_over":
      await onChat(member, action, (tx, conversation, now) => claim(tx, member, conversation, now));
      return {};
    case "return_to_ai":
      return returnToAi(member, action);
    case "assign":
      return assign(member, action);
    case "reply":
      return reply(member, action);
    case "send_template":
      return sendTemplate(member, action);
    case "set_stage":
      return setStage(member, action);
    case "confirm_order":
      return confirmOrder(member, action);
    case "mark_read":
      await onChat(member, action, async (tx, { id }) => {
        await tx.update(conversations).set({ isUnread: false }).where(eq(conversations.id, id));
      });
      return {};
    case "write_as_test":
      return writeAsTest(member, action.text);
    case "clear_test":
      await clearTest(member);
      return {};
    default:
      if (!canChangeSettings(member)) throw new AppError("not_allowed", "Only an admin can change this.");
      if (isCatalogueAction(action)) {
        await changeCatalogue(member.workspaceId, action);
        return {};
      }
      if (isConnectionAction(action)) {
        await changeConnection(member, action);
        return {};
      }
      return changeSettings(member, action);
  }
}

export async function answerAfterwards(member: Member, { answerNext }: ActionResult): Promise<void> {
  if (answerNext) await respond(member.workspaceId, answerNext);
}

type Work<Result> = (tx: Transaction, conversation: Conversation, now: Date) => Promise<Result>;

/** Locks the chat and checks that this person may work on it. */
async function onChat<Result>(member: Member, { conversationId }: { conversationId: string }, work: Work<Result>): Promise<Result> {
  return db().transaction(async (tx) => {
    const conversation = await lockConversation(tx, member.workspaceId, conversationId);
    if (!conversation) throw new AppError("not_found", "This chat does not exist.");
    if (!canWorkOn(member, conversation)) throw new AppError("not_allowed", "A colleague has this chat. Only they or an admin can change it.");
    const result = await work(tx, conversation, await shopNow(tx, member.workspaceId));
    await touch(tx, member.workspaceId);
    return result;
  });
}

/** Puts the chat in a person's hands. The new turn makes any answer the assistant is still writing worthless. */
async function claim(tx: Transaction, member: Member, conversation: Conversation, now: Date, person: { id: string; name: string } = member): Promise<void> {
  if (conversation.handler === "person" && conversation.assigneeId === person.id) return;
  await tx
    .update(conversations)
    .set({ handler: "person", assigneeId: person.id, turn: conversation.turn + 1, isUnread: person.id !== member.id, nextFollowUpAt: null })
    .where(eq(conversations.id, conversation.id));
  await note(tx, member, conversation, person.id === member.id ? "took over the chat" : `gave the chat to ${person.name}`, now);
}

async function returnToAi(member: Member, action: Action<"return_to_ai">): Promise<ActionResult> {
  const isOurTurn = await onChat(member, action, async (tx, conversation, now) => {
    const [account] = await tx
      .select({ isAiEnabled: accounts.isAiEnabled })
      .from(accounts)
      .where(and(eq(accounts.workspaceId, member.workspaceId), eq(accounts.channel, conversation.channel)));
    if (!account?.isAiEnabled && !conversation.isTest) throw new AppError("conflict", "The assistant is switched off on this channel.");
    await tx
      .update(conversations)
      .set({ handler: "ai", assigneeId: null, handoverReason: null, turn: conversation.turn + 1 })
      .where(eq(conversations.id, conversation.id));
    await note(tx, member, conversation, "gave the chat back to the assistant", now);
    await replan(tx, member.workspaceId, conversation.id);
    const { lastInboundAt, lastOutboundAt } = conversation;
    return lastInboundAt !== null && (lastOutboundAt === null || lastInboundAt > lastOutboundAt);
  });
  return isOurTurn ? { answerNext: action.conversationId } : {};
}

async function assign(member: Member, action: Action<"assign">): Promise<ActionResult> {
  await onChat(member, action, async (tx, conversation, now) => {
    const [person] = await tx
      .select({ id: people.id, name: people.name })
      .from(people)
      .where(and(eq(people.id, action.personId), eq(people.workspaceId, member.workspaceId)));
    if (!person) throw new AppError("not_found", "There is no such person in this shop.");
    await claim(tx, member, conversation, now, person);
  });
  return {};
}

/** Writing to a customer takes the chat over, so the assistant never talks across a person. */
async function reply(member: Member, action: Action<"reply">): Promise<ActionResult> {
  await onChat(member, action, async (tx, conversation, now) => {
    const decision = canSend(conversation, "person", "text", now);
    if (!decision.allowed) throw new AppError("window_closed", decision.reason);
    await claim(tx, member, conversation, now);
  });
  return send(member, { conversationId: action.conversationId, body: action.text });
}

async function sendTemplate(member: Member, action: Action<"send_template">): Promise<ActionResult> {
  const { customer, product } = await onChat(member, action, async (tx, conversation, now) => {
    const decision = canSend(conversation, "person", "template", now);
    if (!decision.allowed) throw new AppError("window_closed", decision.reason);
    const [row] = await tx
      .select({ customer: contacts.name, optedOutAt: contacts.optedOutAt, product: products.name })
      .from(contacts)
      .leftJoin(products, and(eq(products.workspaceId, member.workspaceId), eq(products.sku, conversation.interestSku ?? "")))
      .where(eq(contacts.id, conversation.contactId));
    if (!row) throw new Error("The conversation has no contact");
    if (row.optedOutAt) throw new AppError("window_closed", "The customer asked not to be messaged.");
    await claim(tx, member, conversation, now);
    return row;
  });
  const { profile } = await readShop(db(), member.workspaceId);
  return send(member, { conversationId: action.conversationId, kind: "template", ...followUp("template", profile, customer, product) });
}

async function send(member: Member, message: { conversationId: string; body: string; kind?: "template"; template?: { name: string; parameters: string[] } }): Promise<ActionResult> {
  const result = await sendMessage({ workspaceId: member.workspaceId, author: "person", personId: member.id, also: { isUnread: false, handoverReason: null }, ...message });
  if (!result.sent && !result.stale) throw new AppError("window_closed", result.decision.reason);
  return {};
}

async function setStage(member: Member, action: Action<"set_stage">): Promise<ActionResult> {
  await onChat(member, action, async (tx, conversation, now) => {
    if (action.stage === conversation.stage) return;
    await moveTo(tx, member, conversation, action.stage, now);
  });
  return {};
}

async function moveTo(tx: Transaction, member: Member, conversation: Conversation, stage: Conversation["stage"], now: Date): Promise<void> {
  await tx.update(conversations).set({ stage, stageChangedAt: now }).where(eq(conversations.id, conversation.id));
  await note(tx, member, conversation, `moved the lead to ${stage}`, now);
  await replan(tx, member.workspaceId, conversation.id);
  if (stage === "qualified") await announce(tx, member.workspaceId, conversation.id, "lead_qualified");
  if (stage === "won") await announce(tx, member.workspaceId, conversation.id, "lead_won");
}

async function confirmOrder(member: Member, action: Action<"confirm_order">): Promise<ActionResult> {
  await onChat(member, action, async (tx, conversation, now) => {
    if (conversation.isTest) throw new AppError("conflict", "This is a test chat. Its order is not a real one.");
    const [order] = await tx
      .update(orders)
      .set({ status: "confirmed" })
      .where(and(eq(orders.conversationId, conversation.id), eq(orders.status, "draft")))
      .returning();
    if (!order) throw new AppError("conflict", "There is no open order in this chat.");
    const [product] = await tx
      .update(products)
      .set({ stock: sql`${products.stock} - ${order.quantity}` })
      .where(and(eq(products.workspaceId, member.workspaceId), eq(products.sku, order.sku), or(isNull(products.stock), gte(products.stock, order.quantity))))
      .returning();
    if (!product) throw new AppError("conflict", "The stock no longer covers this order.");
    await tx.update(conversations).set({ value: order.total }).where(eq(conversations.id, conversation.id));
    await note(tx, member, conversation, `confirmed order ${order.number}`, now);
    if (conversation.stage !== "won") await moveTo(tx, member, conversation, "won", now);
  });
  return {};
}

type Setting = Action<"set_ai" | "set_comment_rule" | "add_person" | "new_link">;

async function changeSettings(member: Member, action: Setting): Promise<ActionResult> {
  const { workspaceId } = member;
  switch (action.type) {
    case "set_ai":
      await setAi(workspaceId, action);
      break;
    case "set_comment_rule":
      await db().update(commentRules).set({ keywords: action.keywords, isEnabled: action.isEnabled }).where(eq(commentRules.workspaceId, workspaceId));
      break;
    case "add_person":
      return addPerson(member, action);
    case "new_link": {
      const [person] = await db()
        .select({ authUserId: people.authUserId })
        .from(people)
        .where(and(eq(people.id, action.personId), eq(people.workspaceId, workspaceId)));
      if (!person?.authUserId) throw new AppError("not_found", "This person has no login.");
      return { link: (await renewLink(person.authUserId)).path };
    }
  }
  await touch(db(), workspaceId);
  return {};
}

/** Switching off also stops answers in progress. Customers who are waiting go to the team. */
async function setAi(workspaceId: string, { channel, isEnabled }: Action<"set_ai">): Promise<void> {
  await db().transaction(async (tx) => {
    await tx
      .update(accounts)
      .set({ isAiEnabled: isEnabled })
      .where(and(eq(accounts.workspaceId, workspaceId), eq(accounts.channel, channel)));
    if (isEnabled) return;
    await tx
      .update(conversations)
      .set({ ...SWITCHED_OFF, turn: sql`${conversations.turn} + 1` })
      .where(
        and(
          eq(conversations.workspaceId, workspaceId),
          eq(conversations.channel, channel),
          eq(conversations.handler, "ai"),
          gt(conversations.lastInboundAt, sql`coalesce(${conversations.lastOutboundAt}, '-infinity'::timestamptz)`),
        ),
      );
  });
}

async function addPerson(member: Member, { name, email, role }: Action<"add_person">): Promise<ActionResult> {
  if (member.isDemo) throw new AppError("not_allowed", "The demo has no logins. Switch between its three people instead.");
  const { userId, path } = await inviteUser(email);
  try {
    await db().insert(people).values({ workspaceId: member.workspaceId, name, role, authUserId: userId });
  } catch (error) {
    // A login without a person sees nothing, and its email address would stay taken. Never delete a colleague's.
    const [owner] = await db().select({ id: people.id }).from(people).where(eq(people.authUserId, userId));
    if (!owner) await deleteUser(userId);
    throw error;
  }
  await touch(db(), member.workspaceId);
  return { link: path };
}

async function note(tx: Transaction, member: Member, conversation: Conversation, text: string, createdAt: Date): Promise<void> {
  await tx.insert(activity).values({ workspaceId: member.workspaceId, conversationId: conversation.id, actor: member.name, text, createdAt });
}
