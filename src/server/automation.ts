import "server-only";
import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import type { AutomationType } from "@/domain/automation";
import { db, type Executor } from "./db/client";
import { automationEvents, contacts, conversations, products } from "./db/schema";
import { env } from "./env";
import { logError } from "./log";
import { shopNow, touch } from "./workspace";

const MAX_ATTEMPTS = 8;
const TIMEOUT_MS = 5_000;

/** Writes news for n8n in the same transaction as the change, so neither exists without the other. */
export async function announce(tx: Executor, workspaceId: string, conversationId: string, type: AutomationType, extra: Record<string, string | number | null> = {}): Promise<void> {
  const [lead] = await tx
    .select({
      customer: contacts.name,
      channel: conversations.channel,
      stage: conversations.stage,
      reason: conversations.handoverReason,
      product: products.name,
      value: conversations.value,
      facts: conversations.facts,
      isTest: conversations.isTest,
    })
    .from(conversations)
    .innerJoin(contacts, eq(contacts.id, conversations.contactId))
    .leftJoin(products, and(eq(products.workspaceId, conversations.workspaceId), eq(products.sku, conversations.interestSku)))
    .where(eq(conversations.id, conversationId));
  if (!lead || lead.isTest) return;
  const { facts, isTest: _, ...rest } = lead;
  await tx.insert(automationEvents).values({
    workspaceId,
    type,
    data: { conversationId, ...rest, need: facts.need ?? null, budget: facts.budget ?? null, timing: facts.timing ?? null, ...extra },
    createdAt: await shopNow(tx, workspaceId),
  });
}

/**
 * Delivers waiting news to n8n, oldest first. It can arrive twice when n8n answers too late,
 * which is why every event carries an id.
 */
export async function deliverNews(workspaceId: string): Promise<void> {
  const { N8N_WEBHOOK_URL: url, N8N_WEBHOOK_TOKEN: token } = env;
  if (!url || !token) return;
  const waiting = await db()
    .select()
    .from(automationEvents)
    .where(and(eq(automationEvents.workspaceId, workspaceId), isNull(automationEvents.deliveredAt), lt(automationEvents.attempts, MAX_ATTEMPTS)))
    .orderBy(asc(automationEvents.seq))
    .limit(20);
  for (const { id, type, data, createdAt } of waiting) {
    const problem = await post(url, token, { id, type, at: createdAt.toISOString(), ...data });
    await db()
      .update(automationEvents)
      .set({ attempts: sql`${automationEvents.attempts} + 1`, error: problem, ...(!problem && { deliveredAt: await shopNow(db(), workspaceId) }) })
      .where(eq(automationEvents.id, id));
    await touch(db(), workspaceId);
    // n8n is down. The rest waits for the next round instead of running into the same wall.
    if (problem) return;
  }
}

async function post(url: string, token: string, body: unknown): Promise<string | null> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok ? null : `n8n answered with status ${response.status}.`;
  } catch (error) {
    logError("n8n.unreachable", error);
    return "n8n could not be reached.";
  }
}
