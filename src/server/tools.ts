import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { TOOLS, type ToolInput, type ToolName } from "@/agent/tools";
import { nextStage, type LeadEvent } from "@/domain/lead";
import { freeSlots } from "@/domain/slots";
import { formatShopTime } from "@/domain/time";
import { announce } from "./automation";
import { db, type Transaction } from "./db/client";
import { activity, bookings, conversations, faqs, orders, products } from "./db/schema";
import { lockConversation, type Conversation } from "./send";
import { shopNow, touch } from "./workspace";

export interface ToolContext {
  workspaceId: string;
  conversationId: string;
  turn: number;
}

/** The model asked for something that does not work. It reads the message and can try again. */
export class ToolRefusal extends Error {}
/** The chat moved on while the model was thinking. Nothing it still wants to do counts. */
export class StaleTurn extends Error {}

type LookupName = Exclude<ToolName, "send_reply" | "hand_over">;
type Handlers = { [Name in LookupName]: (input: ToolInput<Name>, context: ToolContext) => Promise<unknown> };

const handlers: Handlers = {
  async search_products({ use, riderHeightCm, maxPrice }, { workspaceId }) {
    const all = await db().select().from(products).where(eq(products.workspaceId, workspaceId)).orderBy(asc(products.price), asc(products.sku));
    const found = all.filter(
      (product) =>
        (!use || product.uses.includes(use)) &&
        (!riderHeightCm || (riderHeightCm >= product.heightMinCm && riderHeightCm <= product.heightMaxCm)) &&
        (!maxPrice || product.price <= maxPrice),
    );
    return {
      products: found.map(({ sku, name, summary, price, rangeKm, weightKg, heightMinCm, heightMaxCm, stock }) => ({
        sku,
        name,
        summary,
        price,
        rangeKm,
        weightKg,
        riderHeightCm: `${heightMinCm} to ${heightMaxCm}`,
        inStock: stock > 0,
      })),
      ...(found.length === 0 && { note: "No bike fits all filters. Try with fewer." }),
    };
  },

  async shop_info({ topic }, { workspaceId }) {
    const [faq] = await db()
      .select({ answer: faqs.answer })
      .from(faqs)
      .where(and(eq(faqs.workspaceId, workspaceId), eq(faqs.topic, topic)));
    if (!faq) throw new ToolRefusal("The shop has no answer on this topic.");
    return faq;
  },

  async free_slots(_input, { workspaceId }) {
    const taken = await db().select({ at: bookings.startsAt }).from(bookings).where(eq(bookings.workspaceId, workspaceId));
    return { slots: freeSlots(await shopNow(db(), workspaceId), taken.map(({ at }) => at)) };
  },

  async book_visit({ kind, startsAt, sku }, context) {
    return change(context, async (tx, conversation, now) => {
      const product = sku ? await findProduct(tx, context.workspaceId, sku) : null;
      const at = new Date(startsAt);
      const taken = await tx.select({ at: bookings.startsAt }).from(bookings).where(eq(bookings.workspaceId, context.workspaceId));
      const isFree = freeSlots(now, taken.map((row) => row.at)).some((slot) => slot.startsAt === at.toISOString());
      if (!isFree) throw new ToolRefusal("That time is not free. Read free_slots again.");
      const [booked] = await tx
        .insert(bookings)
        .values({ workspaceId: context.workspaceId, conversationId: conversation.id, kind, startsAt: at })
        // The unique index on the time settles it when two customers want the same slot at once.
        .onConflictDoNothing()
        .returning();
      if (!booked) throw new ToolRefusal("The time was just taken, or this customer already has a booking.");
      if (product) await tx.update(conversations).set({ interestSku: product.sku, value: product.price }).where(eq(conversations.id, conversation.id));
      await progress(tx, conversation, { type: "commitment" }, now);
      const label = formatShopTime(at);
      await note(tx, context, `booked a ${kind === "call" ? "call" : "test ride"} for ${label}`, now);
      await announce(tx, context.workspaceId, conversation.id, "visit_booked", { visit: kind, startsAt: at.toISOString(), when: label });
      return { booked: label };
    });
  },

  async save_lead({ interestSku, ...facts }, context) {
    return change(context, async (tx, conversation, now) => {
      const merged = { ...conversation.facts, ...facts };
      const product = interestSku ? await findProduct(tx, context.workspaceId, interestSku) : null;
      await tx
        .update(conversations)
        .set({ facts: merged, ...(product && { interestSku: product.sku, value: product.price }) })
        .where(eq(conversations.id, conversation.id));
      await progress(tx, conversation, { type: "facts", facts: merged }, now);
      return { saved: true };
    });
  },

  async draft_order({ sku, quantity, delivery }, context) {
    return change(context, async (tx, conversation, now) => {
      const product = await findProduct(tx, context.workspaceId, sku);
      if (product.stock < quantity) throw new ToolRefusal(`Only ${product.stock} in stock. Offer a person's help with a back order.`);
      const deliveryFee = delivery === "delivery" ? DELIVERY_FEE : 0;
      const total = product.price * quantity + deliveryFee;
      const number = `T-${1000 + (await countOrders(tx, context.workspaceId))}`;
      const [order] = await tx
        .insert(orders)
        .values({ workspaceId: context.workspaceId, conversationId: conversation.id, number, sku: product.sku, quantity, total, delivery, createdAt: now })
        .onConflictDoNothing()
        .returning();
      if (!order) throw new ToolRefusal("This customer already has an open order. A person has to change it.");
      await tx.update(conversations).set({ interestSku: product.sku, value: total }).where(eq(conversations.id, conversation.id));
      await progress(tx, conversation, { type: "commitment" }, now);
      await note(tx, context, `drafted order ${number}`, now);
      await announce(tx, context.workspaceId, conversation.id, "order_drafted", { orderNumber: number, total });
      return { orderNumber: number, bikePrice: product.price, deliveryFee, total, status: "A person in the shop confirms it and sends the payment link." };
    });
  },
};

const DELIVERY_FEE = 90;

export async function runLookup(name: LookupName, input: unknown, context: ToolContext): Promise<unknown> {
  // The map keeps name and input together, which TypeScript cannot follow through a union.
  const handler = handlers[name] as (input: unknown, context: ToolContext) => Promise<unknown>;
  return handler(TOOLS[name].input.parse(input), context);
}

/** Writes on behalf of the assistant, as long as it still has the chat. */
async function change<Result>(context: ToolContext, work: (tx: Transaction, conversation: Conversation, now: Date) => Promise<Result>): Promise<Result> {
  return db().transaction(async (tx) => {
    const conversation = await lockConversation(tx, context.workspaceId, context.conversationId);
    if (!conversation || conversation.handler !== "ai" || conversation.turn !== context.turn) throw new StaleTurn();
    const result = await work(tx, conversation, await shopNow(tx, context.workspaceId));
    await touch(tx, context.workspaceId);
    return result;
  });
}

async function progress(tx: Transaction, conversation: Conversation, event: LeadEvent, now: Date): Promise<void> {
  const stage = nextStage(conversation.stage, event);
  if (stage === conversation.stage) return;
  await tx.update(conversations).set({ stage, stageChangedAt: now }).where(eq(conversations.id, conversation.id));
  if (stage === "qualified") await announce(tx, conversation.workspaceId, conversation.id, "lead_qualified");
}

async function findProduct(tx: Transaction, workspaceId: string, sku: string) {
  const [product] = await tx
    .select()
    .from(products)
    .where(and(eq(products.workspaceId, workspaceId), eq(products.sku, sku)));
  if (!product) throw new ToolRefusal(`There is no bike with the sku ${sku}. Use one from search_products.`);
  return product;
}

async function countOrders(tx: Transaction, workspaceId: string): Promise<number> {
  const [row] = await tx.select({ count: sql<number>`count(*)::int` }).from(orders).where(eq(orders.workspaceId, workspaceId));
  return row?.count ?? 0;
}

async function note(tx: Transaction, { workspaceId, conversationId }: ToolContext, text: string, createdAt: Date): Promise<void> {
  await tx.insert(activity).values({ workspaceId, conversationId, actor: "Assistant", text, createdAt });
}
