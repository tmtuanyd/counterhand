import "server-only";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { SCRIPTS } from "@/agent/scripts";
import type { RunStep } from "@/agent/types";
import type { ShopProfile } from "@/domain/shop";
import { formatShopTime } from "@/domain/time";
import type { Author, Channel, DeliveryStatus, Handler, LeadFacts, MessageKind, Role, Stage } from "@/domain/types";
import { canChangeSettings } from "@/domain/permissions";
import type { LoginKind } from "@/channels/login";
import { canSend, windowClosesAt } from "@/domain/window";
import { db } from "./db/client";
import { accounts, activity, automationEvents, bookings, commentRules, comments, contacts, conversations, faqs, messages, orders, people, posts, products, runs, webhookEvents, workspaces } from "./db/schema";
import { env } from "./env";
import { hasLogin } from "./login";
import type { Member } from "./session";
import { canKeepSecrets, verifyTokenFor } from "./vault";

/** What the browser gets. Dates are ISO strings, because these objects travel as JSON. */
export interface DeskView {
  revision: number;
  now: string;
  shop: ShopProfile;
  people: { id: string; name: string; role: Role }[];
  chats: ChatRow[];
  open: OpenChat | null;
  phone: PhoneView | null;
}

export interface ChatRow {
  id: string;
  customer: string;
  channel: Channel;
  handler: Handler;
  assigneeId: string | null;
  handoverReason: string | null;
  stage: Stage;
  value: number | null;
  product: string | null;
  sku: string | null;
  isTest: boolean;
  isUnread: boolean;
  isAnswering: boolean;
  /** An order the assistant drafted. A person has to confirm it. */
  hasDraftOrder: boolean;
  lastMessageAt: string;
  lastMessageText: string;
  nextFollowUpAt: string | null;
}

export interface MessageView {
  id: string;
  author: Author;
  personName: string | null;
  kind: MessageKind;
  body: string;
  status: DeliveryStatus;
  error: string | null;
  createdAt: string;
}

export interface RunView {
  id: string;
  mode: "live" | "recorded" | "none";
  model: string | null;
  outcome: "running" | "replied" | "handed_over" | "discarded" | "failed";
  steps: RunStep[];
  createdAt: string;
}

export interface OpenChat extends ChatRow {
  facts: LeadFacts;
  isOptedOut: boolean;
  comment: { body: string; publicReply: string | null } | null;
  messages: MessageView[];
  runs: RunView[];
  activity: { id: string; actor: string; text: string; createdAt: string }[];
  booking: { kind: "visit" | "call"; when: string } | null;
  order: { number: string; product: string; quantity: number; total: number; delivery: "pickup" | "delivery"; status: "draft" | "confirmed" } | null;
  /** What Meta allows a person to send now. */
  writing: { canWrite: boolean; reason: string | null; canSendTemplate: boolean; closesAt: string | null };
}

export interface PhoneView {
  scriptId: string;
  conversationId: string | null;
  post: { caption: string; product: string; sku: string; price: number } | null;
  comment: { body: string; publicReply: string | null } | null;
  messages: Pick<MessageView, "id" | "author" | "body" | "createdAt" | "personName" | "kind">[];
  isTyping: boolean;
  runs: RunView[];
  webhooks: { id: string; summary: string; receivedAt: string; isHandled: boolean }[];
}

export interface DeskQuery {
  chatId?: string;
  scriptId?: string;
}

export async function revisionOf(workspaceId: string): Promise<number> {
  const [row] = await db().select({ revision: workspaces.revision }).from(workspaces).where(eq(workspaces.id, workspaceId));
  return row?.revision ?? 0;
}

export async function loadDesk(member: Member, { chatId, scriptId }: DeskQuery): Promise<DeskView> {
  const { workspaceId } = member;
  // Read first. A change that lands in between is then newer than this number and gets fetched again.
  const [shop] = await db().select({ revision: workspaces.revision, offset: workspaces.clockOffsetMs, profile: workspaces.profile }).from(workspaces).where(eq(workspaces.id, workspaceId));
  if (!shop) throw new Error("No such workspace");
  const now = new Date(Date.now() + shop.offset);
  const phone = member.isDemo && scriptId ? await loadPhone(workspaceId, scriptId) : null;
  // Without a choice, the desk follows the customer on the phone.
  const openId = chatId ?? phone?.conversationId;
  const [team, chats, open] = await Promise.all([
    db().select({ id: people.id, name: people.name, role: people.role }).from(people).where(eq(people.workspaceId, workspaceId)).orderBy(asc(people.role), asc(people.name)),
    loadChats(workspaceId),
    openId ? loadOpenChat(workspaceId, openId, now, shop.profile) : null,
  ]);
  return { revision: shop.revision, now: now.toISOString(), shop: shop.profile, people: team, chats, open, phone };
}

/** The newest chats. Older ones are closed or quiet, and the board and the inbox stay quick. */
const CHAT_LIMIT = 200;

async function loadChats(workspaceId: string, chatId?: string): Promise<ChatRow[]> {
  const rows = await db()
    .select({ chat: conversations, customer: contacts.name, product: products.name, orderStatus: orders.status })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(products, and(eq(products.workspaceId, conversations.workspaceId), eq(products.sku, conversations.interestSku)))
    .leftJoin(orders, eq(orders.conversationId, conversations.id))
    .where(and(eq(conversations.workspaceId, workspaceId), chatId ? eq(conversations.id, chatId) : undefined))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(CHAT_LIMIT);
  return rows.map(({ chat, customer, product, orderStatus }) => ({
    id: chat.id,
    customer,
    channel: chat.channel,
    handler: chat.handler,
    assigneeId: chat.assigneeId,
    handoverReason: chat.handoverReason,
    stage: chat.stage,
    value: chat.value,
    product,
    sku: chat.interestSku,
    isTest: chat.isTest,
    isUnread: chat.isUnread,
    isAnswering: chat.handler === "ai" && chat.runLeaseUntil !== null && chat.runLeaseUntil > new Date(),
    hasDraftOrder: orderStatus === "draft",
    lastMessageAt: chat.lastMessageAt.toISOString(),
    lastMessageText: chat.lastMessageText,
    nextFollowUpAt: chat.nextFollowUpAt?.toISOString() ?? null,
  }));
}

async function loadOpenChat(workspaceId: string, chatId: string, now: Date, { timeZone }: ShopProfile): Promise<OpenChat | null> {
  const [row] = await loadChats(workspaceId, chatId);
  if (!row) return null;
  const [[more], thread, attempts, log, [booking], [order], [comment]] = await Promise.all([
    db()
      .select({ facts: conversations.facts, lastInboundAt: conversations.lastInboundAt, channel: conversations.channel, optedOutAt: contacts.optedOutAt })
      .from(conversations)
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .where(eq(conversations.id, chatId)),
    loadMessages(chatId),
    loadRuns(chatId),
    db().select().from(activity).where(eq(activity.conversationId, chatId)).orderBy(asc(activity.seq)),
    db().select().from(bookings).where(eq(bookings.conversationId, chatId)),
    db()
      .select({ order: orders, product: products.name })
      .from(orders)
      .innerJoin(products, and(eq(products.workspaceId, orders.workspaceId), eq(products.sku, orders.sku)))
      .where(eq(orders.conversationId, chatId)),
    db().select({ body: comments.body, publicReply: comments.publicReply }).from(comments).where(eq(comments.conversationId, chatId)),
  ]);
  if (!more) return null;
  const decision = canSend(more, "person", "text", now);
  const template = canSend(more, "person", "template", now);
  return {
    ...row,
    facts: more.facts,
    isOptedOut: more.optedOutAt !== null,
    comment: comment ?? null,
    messages: thread,
    runs: attempts,
    activity: log.map(({ id, actor, text, createdAt }) => ({ id, actor, text, createdAt: createdAt.toISOString() })),
    booking: booking ? { kind: booking.kind, when: formatShopTime(booking.startsAt, timeZone) } : null,
    order: order ? { number: order.order.number, product: order.product, quantity: order.order.quantity, total: order.order.total, delivery: order.order.delivery, status: order.order.status } : null,
    writing: {
      canWrite: decision.allowed,
      reason: decision.allowed ? null : decision.reason,
      canSendTemplate: template.allowed && more.optedOutAt === null,
      closesAt: more.lastInboundAt ? windowClosesAt(more.lastInboundAt).toISOString() : null,
    },
  };
}

async function loadMessages(chatId: string): Promise<MessageView[]> {
  const rows = await db().select({ message: messages, personName: people.name }).from(messages).leftJoin(people, eq(people.id, messages.personId)).where(eq(messages.conversationId, chatId)).orderBy(asc(messages.seq));
  return rows.map(({ message, personName }) => ({
    id: message.id,
    author: message.author,
    personName,
    kind: message.kind,
    body: message.body,
    status: message.status,
    error: message.error,
    createdAt: message.createdAt.toISOString(),
  }));
}

async function loadRuns(chatId: string): Promise<RunView[]> {
  const rows = await db().select().from(runs).where(eq(runs.conversationId, chatId)).orderBy(asc(runs.createdAt));
  return rows.map(({ id, mode, model, outcome, steps, createdAt }) => ({ id, mode, model, outcome, steps, createdAt: createdAt.toISOString() }));
}

/** The demo's customer side. It shows only what this customer would see on their phone. */
async function loadPhone(workspaceId: string, scriptId: string): Promise<PhoneView | null> {
  const script = SCRIPTS.find(({ id }) => id === scriptId);
  if (!script) return null;
  const { channel, customer } = script;
  const [[chat], [comment], [post], webhooks] = await Promise.all([
    db()
      .select({ id: conversations.id, handler: conversations.handler, runLeaseUntil: conversations.runLeaseUntil })
      .from(conversations)
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .where(and(eq(contacts.workspaceId, workspaceId), eq(contacts.channel, channel), eq(contacts.externalId, customer.externalId))),
    db()
      .select({ body: comments.body, publicReply: comments.publicReply })
      .from(comments)
      .where(and(eq(comments.workspaceId, workspaceId), eq(comments.authorExternalId, customer.externalId))),
    db()
      .select({ caption: posts.caption, product: products.name, sku: products.sku, price: products.price })
      .from(posts)
      .innerJoin(products, and(eq(products.workspaceId, posts.workspaceId), eq(products.sku, posts.sku)))
      .where(and(eq(posts.workspaceId, workspaceId), eq(posts.sku, script.comment?.sku ?? ""))),
    db()
      .select({ id: webhookEvents.id, summary: webhookEvents.summary, receivedAt: webhookEvents.receivedAt, handledAt: webhookEvents.handledAt })
      .from(webhookEvents)
      .where(and(eq(webhookEvents.workspaceId, workspaceId), sql`${webhookEvents.event}->'from'->>'id' = ${customer.externalId}`))
      .orderBy(asc(webhookEvents.seq)),
  ]);
  const [thread, attempts] = chat ? await Promise.all([loadMessages(chat.id), loadRuns(chat.id)]) : [[], []];
  return {
    scriptId,
    conversationId: chat?.id ?? null,
    post: post ?? null,
    comment: comment ?? null,
    messages: thread.filter(({ status }) => status !== "failed").map(({ id, author, body, createdAt, personName, kind }) => ({ id, author, body, createdAt, personName, kind })),
    isTyping: chat?.handler === "ai" && chat.runLeaseUntil !== null && chat.runLeaseUntil > new Date(),
    runs: attempts,
    webhooks: webhooks.map(({ id, summary, receivedAt, handledAt }) => ({ id, summary, receivedAt: receivedAt.toISOString(), isHandled: handledAt !== null })),
  };
}

export interface ShopView {
  products: Pick<typeof products.$inferSelect, "sku" | "name" | "summary" | "price" | "details" | "stock">[];
  faqs: { topic: string; question: string; answer: string }[];
  rule: { keywords: string[]; isEnabled: boolean };
  accounts: { channel: Channel; name: string; transport: "simulated" | "meta"; isAiEnabled: boolean; isSharedApp: boolean }[];
  comments: { id: string; channel: Channel; author: string; body: string; publicReply: string | null; conversationId: string | null; createdAt: string }[];
  webhooks: { id: string; channel: Channel; summary: string; receivedAt: string; error: string | null }[];
  news: { id: string; type: (typeof automationEvents.$inferSelect)["type"]; customer: string; createdAt: string; deliveredAt: string | null; error: string | null }[];
  connections: {
    /** Whose Claude answers: the shop's own key, the one of whoever runs this copy, recordings in the demo, or nobody. */
    model: "own" | "shared" | "recorded" | "none";
    n8n: boolean;
    supabase: boolean;
    /** What an admin enters in the shop's own Meta app. Null in the demo, for agents, and where no keys can be stored. */
    webhook: { path: string; verifyToken: string } | null;
    /** What can be connected by signing in to Facebook. */
    login: Record<LoginKind, boolean>;
  };
}

/** Catalogue and connections: what the assistant knows, and what is plugged in. */
export async function loadShop(member: Member): Promise<ShopView> {
  const { workspaceId, isDemo } = member;
  const [[workspace], catalogue, answers, [rule], channels, recentComments, webhooks, news] = await Promise.all([
    db().select({ modelKey: workspaces.modelKey }).from(workspaces).where(eq(workspaces.id, workspaceId)),
    db().select().from(products).where(and(eq(products.workspaceId, workspaceId), eq(products.isArchived, false))).orderBy(asc(products.price), asc(products.sku)),
    db().select({ topic: faqs.topic, question: faqs.question, answer: faqs.answer }).from(faqs).where(eq(faqs.workspaceId, workspaceId)).orderBy(asc(faqs.topic)),
    db().select().from(commentRules).where(eq(commentRules.workspaceId, workspaceId)),
    db().select().from(accounts).where(eq(accounts.workspaceId, workspaceId)),
    db().select().from(comments).where(eq(comments.workspaceId, workspaceId)).orderBy(desc(comments.createdAt)).limit(10),
    db().select().from(webhookEvents).where(eq(webhookEvents.workspaceId, workspaceId)).orderBy(desc(webhookEvents.seq)).limit(10),
    db().select().from(automationEvents).where(eq(automationEvents.workspaceId, workspaceId)).orderBy(desc(automationEvents.seq)).limit(10),
  ]);
  const order: Channel[] = ["whatsapp", "instagram", "messenger"];
  return {
    products: catalogue.map(({ sku, name, summary, price, details, stock }) => ({ sku, name, summary, price, details, stock })),
    faqs: answers,
    rule: { keywords: rule?.keywords ?? [], isEnabled: rule?.isEnabled ?? false },
    accounts: channels.map(({ channel, name, transport, isAiEnabled, isSharedApp }) => ({ channel, name, transport, isAiEnabled, isSharedApp })).sort((a, b) => order.indexOf(a.channel) - order.indexOf(b.channel)),
    comments: recentComments.map(({ id, channel, authorName, body, publicReply, conversationId, createdAt }) => ({ id, channel, author: authorName, body, publicReply, conversationId, createdAt: createdAt.toISOString() })),
    webhooks: webhooks.map(({ id, channel, summary, receivedAt, error }) => ({ id, channel, summary, receivedAt: receivedAt.toISOString(), error })),
    news: news.map(({ id, type, data, createdAt, deliveredAt, error }) => ({ id, type, customer: String(data.customer ?? ""), createdAt: createdAt.toISOString(), deliveredAt: deliveredAt?.toISOString() ?? null, error })),
    connections: {
      model: workspace?.modelKey ? "own" : env.ANTHROPIC_API_KEY ? "shared" : isDemo ? "recorded" : "none",
      n8n: Boolean(env.N8N_WEBHOOK_URL),
      supabase: Boolean(env.SUPABASE_URL),
      webhook: !isDemo && canChangeSettings(member) && canKeepSecrets() ? { path: `/api/webhooks/meta/${workspaceId}`, verifyToken: verifyTokenFor(workspaceId) } : null,
      login: { whatsapp: !isDemo && hasLogin("whatsapp"), page: !isDemo && hasLogin("page") },
    },
  };
}

/** For the demo clock: when the next follow-up of the assistant is due. */
export async function nextFollowUp(workspaceId: string, now: Date): Promise<Date | null> {
  const [row] = await db()
    .select({ at: conversations.nextFollowUpAt })
    .from(conversations)
    .where(and(eq(conversations.workspaceId, workspaceId), inArray(conversations.handler, ["ai"]), gt(conversations.nextFollowUpAt, now)))
    .orderBy(asc(conversations.nextFollowUpAt))
    .limit(1);
  return row?.at ?? null;
}
