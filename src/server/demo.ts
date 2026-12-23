import "server-only";
import { and, eq, gt, isNotNull, lt, sql } from "drizzle-orm";
import { newExternalId } from "@/channels/meta-write";
import { buildSeed } from "@/seed/build";
import { ACCOUNTS, COMMENT_KEYWORDS, DEMO_START, FAQS, PEOPLE, POSTS, PRODUCTS, SHOP } from "@/seed/shop";
import { db, type Transaction } from "./db/client";
import { accounts, bookings, commentRules, contacts, conversations, faqs, messages, people, posts, products, sessions, workspaces } from "./db/schema";
import { env } from "./env";
import { AppError } from "./errors";
import { log } from "./log";
import { planFor } from "./send";

const KEPT_FOR_MS = 48 * 3_600_000;

/** Makes a private shop with sample data for one visitor, and signs them in as its admin. */
export async function createDemo(tokenHash: string, address: string | null): Promise<void> {
  await db().transaction(async (tx) => {
    // Counting and inserting must not interleave, or many requests at once would all pass the limits.
    await tx.execute(sql`select pg_advisory_xact_lock(720409)`);
    await tx.delete(workspaces).where(and(eq(workspaces.isDemo, true), lt(workspaces.createdAt, new Date(Date.now() - KEPT_FOR_MS))));
    await checkLimits(tx, address);
    const workspaceId = await insertShop(tx, { isDemo: true, profile: SHOP, createdFrom: address, clockOffsetMs: DEMO_START.getTime() - Date.now() });
    await insertCatalogue(tx, workspaceId);
    const [admin, ...agents] = await tx.insert(people).values(PEOPLE.map((person) => ({ ...person, workspaceId }))).returning();
    if (!admin) throw new Error("The shop has no people");
    await tx.insert(accounts).values(ACCOUNTS.map((account) => ({ ...account, workspaceId, externalId: `demo-${newExternalId(account.channel)}` })));
    await insertChats(tx, workspaceId, [admin.id, ...agents.map(({ id }) => id)]);
    await tx.insert(sessions).values({ tokenHash, workspaceId, personId: admin.id });
    log("info", "demo.created", { workspaceId });
  });
}

/** An empty shop: its owner fills the catalogue. */
export async function insertShop(tx: Transaction, values: typeof workspaces.$inferInsert): Promise<string> {
  const [workspace] = await tx.insert(workspaces).values(values).returning({ id: workspaces.id });
  if (!workspace) throw new Error("The workspace was not stored");
  const workspaceId = workspace.id;
  await tx.insert(commentRules).values({ workspaceId, keywords: COMMENT_KEYWORDS });
  return workspaceId;
}

async function insertCatalogue(tx: Transaction, workspaceId: string): Promise<void> {
  await tx.insert(products).values(PRODUCTS.map((product) => ({ ...product, workspaceId })));
  await tx.insert(faqs).values(FAQS.map((faq) => ({ ...faq, workspaceId })));
  await tx.insert(posts).values(POSTS.map((post) => ({ ...post, workspaceId, externalId: `post-${post.sku.toLowerCase()}` })));
}

async function insertChats(tx: Transaction, workspaceId: string, personIds: string[]): Promise<void> {
  const rows = buildSeed(workspaceId, personIds, DEMO_START);
  await tx.insert(contacts).values(rows.contacts);
  const chats = await tx.insert(conversations).values(rows.conversations).returning();
  await tx.insert(messages).values(rows.messages);
  await tx.insert(bookings).values(rows.bookings);
  // The same rule that plans follow-ups in a running shop plans them here.
  for (const chat of chats.filter(({ handler, followUpsSent, stage }) => handler === "ai" && followUpsSent < 2 && stage !== "lost")) {
    const { at } = await planFor(tx, chat);
    if (at) await tx.update(conversations).set({ nextFollowUpAt: at }).where(eq(conversations.id, chat.id));
  }
}

async function checkLimits(tx: Transaction, address: string | null): Promise<void> {
  const [total] = await tx.select({ count: sql<number>`count(*)::int` }).from(workspaces).where(eq(workspaces.isDemo, true));
  if ((total?.count ?? 0) >= env.WORKSPACE_LIMIT) throw new AppError("too_many", "The demo is full right now. Please try again in a few hours.");
  if (!address) return;
  const [recent] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(workspaces)
    .where(and(eq(workspaces.createdFrom, address), isNotNull(workspaces.createdFrom), gt(workspaces.createdAt, new Date(Date.now() - 3_600_000))));
  if ((recent?.count ?? 0) >= env.WORKSPACES_PER_IP_HOUR) throw new AppError("too_many", "Too many demos were started from your network. Please try again in an hour.");
}
