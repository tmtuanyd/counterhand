import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { RunStep } from "@/agent/types";
import type { AutomationType } from "@/domain/automation";
import type { ShopProfile } from "@/domain/shop";
import type { Author, Channel, DeliveryStatus, Handler, LeadFacts, MessageKind, ProductDetail, Role, Stage } from "@/domain/types";

const id = () => uuid("id").primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
/** Amounts of the shop's currency. Exact in the database, and small enough for a number in JavaScript. */
const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: "number" });
const workspaceId = () =>
  uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" });

/** One shop. Every visitor of the demo gets their own. */
export const workspaces = pgTable(
  "workspaces",
  {
    id: id(),
    isDemo: boolean("is_demo").notNull().default(true),
    profile: jsonb("profile").$type<ShopProfile>().notNull(),
    /** Demo time minus real time. Zero for a shop connected to Meta. */
    clockOffsetMs: bigint("clock_offset_ms", { mode: "number" }).notNull().default(0),
    /** Grows with every change, so a browser can ask cheaply whether anything is new. */
    revision: bigint("revision", { mode: "number" }).notNull().default(1),
    /** The shop's own Claude key, sealed by vault.ts. */
    modelKey: text("model_key"),
    modelRuns: integer("model_runs").notNull().default(0),
    createdAt: at("created_at").notNull().defaultNow(),
    createdFrom: text("created_from"),
  },
  (table) => [index("workspaces_created_at").on(table.createdAt), index("workspaces_created_from").on(table.createdFrom, table.createdAt)],
).enableRLS();

export const people = pgTable(
  "people",
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    role: text("role").$type<Role>().notNull(),
    /** The login in Supabase Auth. Empty in the demo, where nobody signs in. */
    authUserId: uuid("auth_user_id").unique(),
  },
  (table) => [index("people_workspace").on(table.workspaceId)],
).enableRLS();

/** The browser of a demo visitor. Real teams sign in with Supabase Auth. Only the hash of its token is stored, so a copy of the database opens nothing. */
export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  workspaceId: workspaceId(),
  personId: uuid("person_id")
    .notNull()
    .references(() => people.id, { onDelete: "cascade" }),
  createdAt: at("created_at").notNull().defaultNow(),
}).enableRLS();

/** A WhatsApp number, an Instagram account or a Facebook page. */
export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    workspaceId: workspaceId(),
    channel: text("channel").$type<Channel>().notNull(),
    /** The id Meta puts in every webhook. It decides which workspace a message belongs to. */
    externalId: text("external_id").notNull().unique(),
    name: text("name").notNull(),
    transport: text("transport").$type<"simulated" | "meta">().notNull().default("simulated"),
    /** The shop's Meta token, sealed by vault.ts, and the app secret if the Meta app is its own. Empty when the tokens come from the environment. */
    credentials: text("credentials"),
    /** Connected by signing in to Facebook, through the Meta app from the environment. */
    isSharedApp: boolean("is_shared_app").notNull().default(false),
    isAiEnabled: boolean("is_ai_enabled").notNull().default(true),
  },
  (table) => [uniqueIndex("accounts_workspace_channel").on(table.workspaceId, table.channel)],
).enableRLS();

export const products = pgTable(
  "products",
  {
    workspaceId: workspaceId(),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    summary: text("summary").notNull(),
    price: money("price").notNull(),
    details: jsonb("details").$type<ProductDetail[]>().notNull().default([]),
    /** Null for what never runs out, such as a service. */
    stock: integer("stock"),
    /** Removed from the catalogue. Orders and chats still name it. */
    isArchived: boolean("is_archived").notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.sku] }), check("products_price_positive", sql`${table.price} > 0`)],
).enableRLS();

export const faqs = pgTable(
  "faqs",
  {
    workspaceId: workspaceId(),
    topic: text("topic").notNull(),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.topic] })],
).enableRLS();

export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    workspaceId: workspaceId(),
    channel: text("channel").$type<Channel>().notNull(),
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    optedOutAt: at("opted_out_at"),
  },
  (table) => [uniqueIndex("contacts_identity").on(table.workspaceId, table.channel, table.externalId)],
).enableRLS();

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    workspaceId: workspaceId(),
    contactId: uuid("contact_id")
      .notNull()
      .unique()
      .references(() => contacts.id, { onDelete: "cascade" }),
    channel: text("channel").$type<Channel>().notNull(),
    handler: text("handler").$type<Handler>().notNull().default("ai"),
    assigneeId: uuid("assignee_id").references(() => people.id, { onDelete: "set null" }),
    /** The team plays the customer. Nothing is sent, and no number counts it. */
    isTest: boolean("is_test").notNull().default(false),
    /** Why the assistant stepped aside, in one sentence for the team. */
    handoverReason: text("handover_reason"),
    /** The product of the post when the chat began with a comment. */
    openedFromSku: text("opened_from_sku"),
    isUnread: boolean("is_unread").notNull().default(true),
    lastInboundAt: at("last_inbound_at"),
    lastOutboundAt: at("last_outbound_at"),
    lastMessageAt: at("last_message_at").notNull(),
    lastMessageText: text("last_message_text").notNull().default(""),
    followUpsSent: integer("follow_ups_sent").notNull().default(0),
    nextFollowUpAt: at("next_follow_up_at"),
    /** Counts customer messages and changes of hands. A reply written against an older turn is thrown away. */
    turn: integer("turn").notNull().default(0),
    /** Set while a run is writing. A lease, so a crashed run does not block the chat. Real time. */
    runLeaseUntil: at("run_lease_until"),
    createdAt: at("created_at").notNull(),
    /** Lead */
    stage: text("stage").$type<Stage>().notNull().default("new"),
    stageChangedAt: at("stage_changed_at").notNull(),
    facts: jsonb("facts").$type<LeadFacts>().notNull().default({}),
    interestSku: text("interest_sku"),
    value: money("value"),
  },
  (table) => [
    index("conversations_inbox").on(table.workspaceId, table.lastMessageAt.desc()),
    index("conversations_due").on(table.workspaceId, table.nextFollowUpAt).where(sql`${table.nextFollowUpAt} is not null`),
    check("conversations_person_has_name", sql`${table.handler} <> 'person' or ${table.assigneeId} is not null`),
  ],
).enableRLS();

export const messages = pgTable(
  "messages",
  {
    id: id(),
    workspaceId: workspaceId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
    author: text("author").$type<Author>().notNull(),
    personId: uuid("person_id").references(() => people.id, { onDelete: "set null" }),
    kind: text("kind").$type<MessageKind>().notNull().default("text"),
    isFollowUp: boolean("is_follow_up").notNull().default(false),
    body: text("body").notNull(),
    /** Meta's id. Unique, because Meta delivers the same webhook more than once. */
    externalId: text("external_id"),
    status: text("status").$type<DeliveryStatus>().notNull(),
    error: text("error"),
    createdAt: at("created_at").notNull(),
  },
  (table) => [
    index("messages_thread").on(table.conversationId, table.seq),
    index("messages_workspace_time").on(table.workspaceId, table.createdAt),
    uniqueIndex("messages_external").on(table.workspaceId, table.externalId),
  ],
).enableRLS();

export const posts = pgTable(
  "posts",
  {
    workspaceId: workspaceId(),
    externalId: text("external_id").notNull(),
    channel: text("channel").$type<Channel>().notNull(),
    sku: text("sku").notNull(),
    caption: text("caption").notNull(),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.externalId] })],
).enableRLS();

export const comments = pgTable(
  "comments",
  {
    id: id(),
    workspaceId: workspaceId(),
    channel: text("channel").$type<Channel>().notNull(),
    postId: text("post_id").notNull(),
    externalId: text("external_id").notNull(),
    authorExternalId: text("author_external_id").notNull(),
    authorName: text("author_name").notNull(),
    body: text("body").notNull(),
    createdAt: at("created_at").notNull(),
    publicReply: text("public_reply"),
    /** Filled once, when the one private message Meta allows has been used. */
    privateReplyAt: at("private_reply_at"),
    conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  },
  (table) => [uniqueIndex("comments_external").on(table.workspaceId, table.externalId)],
).enableRLS();

export const commentRules = pgTable("comment_rules", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  keywords: jsonb("keywords").$type<string[]>().notNull(),
  isEnabled: boolean("is_enabled").notNull().default(true),
}).enableRLS();

export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    workspaceId: workspaceId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .unique()
      .references(() => conversations.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"visit" | "call">().notNull(),
    startsAt: at("starts_at").notNull(),
  },
  (table) => [uniqueIndex("bookings_slot").on(table.workspaceId, table.startsAt)],
).enableRLS();

export const orders = pgTable("orders", {
  id: id(),
  workspaceId: workspaceId(),
  conversationId: uuid("conversation_id")
    .notNull()
    .unique()
    .references(() => conversations.id, { onDelete: "cascade" }),
  number: text("number").notNull(),
  sku: text("sku").notNull(),
  quantity: integer("quantity").notNull(),
  total: money("total").notNull(),
  delivery: text("delivery").$type<"pickup" | "delivery">().notNull(),
  status: text("status").$type<"draft" | "confirmed">().notNull().default("draft"),
  createdAt: at("created_at").notNull(),
}).enableRLS();

/** One attempt of the assistant to answer, with every tool call it made. */
export const runs = pgTable(
  "runs",
  {
    id: id(),
    workspaceId: workspaceId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    mode: text("mode").$type<"live" | "recorded" | "none">().notNull(),
    model: text("model"),
    outcome: text("outcome").$type<"running" | "replied" | "handed_over" | "discarded" | "failed">().notNull(),
    steps: jsonb("steps").$type<RunStep[]>().notNull().default([]),
    createdAt: at("created_at").notNull(),
    finishedAt: at("finished_at"),
  },
  (table) => [index("runs_conversation").on(table.conversationId, table.createdAt)],
).enableRLS();

/** Webhooks are stored before they are answered, and handled afterwards. */
export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: id(),
    workspaceId: workspaceId(),
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
    channel: text("channel").$type<Channel>().notNull(),
    summary: text("summary").notNull(),
    event: jsonb("event").notNull(),
    receivedAt: at("received_at").notNull(),
    handledAt: at("handled_at"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
  },
  (table) => [
    index("webhook_events_pending").on(table.workspaceId, table.seq).where(sql`${table.handledAt} is null`),
    index("webhook_events_recent").on(table.workspaceId, table.seq.desc()),
  ],
).enableRLS();

export const activity = pgTable(
  "activity",
  {
    id: id(),
    workspaceId: workspaceId(),
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    /** A person's name, "Assistant" or "Automation". */
    actor: text("actor").notNull(),
    text: text("text").notNull(),
    createdAt: at("created_at").notNull(),
  },
  (table) => [index("activity_conversation").on(table.conversationId, table.seq)],
).enableRLS();

/** News for n8n: written together with the change it reports, delivered afterwards, and repeated until it arrives. */
export const automationEvents = pgTable(
  "automation_events",
  {
    id: id(),
    workspaceId: workspaceId(),
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
    type: text("type").$type<AutomationType>().notNull(),
    data: jsonb("data").$type<Record<string, string | number | null>>().notNull(),
    createdAt: at("created_at").notNull(),
    deliveredAt: at("delivered_at"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
  },
  (table) => [index("automation_events_recent").on(table.workspaceId, table.seq.desc()), index("automation_events_pending").on(table.seq).where(sql`${table.deliveredAt} is null`)],
).enableRLS();
