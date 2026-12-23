import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { PRODUCT_LIMIT, productSchema, shopProfileSchema, type NewProduct } from "@/domain/shop";
import { db, type Transaction } from "./db/client";
import { faqs, products, workspaces } from "./db/schema";
import { AppError } from "./errors";
import { touch } from "./workspace";

/** Enough for a small shop. The assistant reads the questions with every answer, so they cannot grow without end. */
const ANSWER_LIMIT = 60;
const text = (max: number) => z.string().trim().min(1).max(max);

/** What the owner tells the assistant: the shop, what it sells, and the answers to common questions. */
export const catalogueActions = [
  z.object({ type: z.literal("save_shop"), profile: shopProfileSchema }),
  /** `sku` is left out for a new product. */
  productSchema.extend({ type: z.literal("save_product"), sku: z.string().optional() }),
  /** A product with a name the shop already has replaces that one. */
  z.object({ type: z.literal("import_products"), products: z.array(productSchema).min(1).max(PRODUCT_LIMIT) }),
  z.object({ type: z.literal("remove_product"), sku: z.string() }),
  z.object({ type: z.literal("save_answer"), topic: z.string().optional(), question: text(120), answer: text(1000) }),
  z.object({ type: z.literal("remove_answer"), topic: z.string() }),
] as const;

export type CatalogueAction = z.infer<(typeof catalogueActions)[number]>;

export function isCatalogueAction(action: { type: string }): action is CatalogueAction {
  return catalogueActions.some(({ shape }) => shape.type.value === action.type);
}

export async function changeCatalogue(workspaceId: string, action: CatalogueAction): Promise<void> {
  await db().transaction(async (tx) => {
    // One change at a time per shop, so the limits hold and two new products cannot get the same key.
    await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId)).for("update");
    await apply(tx, workspaceId, action);
    await touch(tx, workspaceId);
  });
}

async function apply(tx: Transaction, workspaceId: string, action: CatalogueAction): Promise<void> {
  switch (action.type) {
    case "save_shop":
      await tx.update(workspaces).set({ profile: action.profile }).where(eq(workspaces.id, workspaceId));
      return;
    case "save_product": {
      const { type: _, sku, ...product } = action;
      if (sku) return expectOne(await tx.update(products).set(product).where(isProduct(workspaceId, sku)).returning({ sku: products.sku }), "This product is not in the catalogue.");
      return addProducts(tx, workspaceId, [product], await loadKeys(tx, workspaceId));
    }
    case "import_products": {
      const keys = await loadKeys(tx, workspaceId);
      const known = new Map(keys.filter(({ isArchived }) => !isArchived).map(({ name, sku }) => [name.toLowerCase(), sku]));
      const isKnown = ({ name }: NewProduct) => known.has(name.toLowerCase());
      for (const product of action.products.filter(isKnown)) await tx.update(products).set(product).where(isProduct(workspaceId, known.get(product.name.toLowerCase()) ?? ""));
      return addProducts(tx, workspaceId, action.products.filter((product) => !isKnown(product)), keys);
    }
    case "remove_product":
      return expectOne(await tx.update(products).set({ isArchived: true }).where(isProduct(workspaceId, action.sku)).returning({ sku: products.sku }), "This product is not in the catalogue.");
    case "save_answer": {
      const { topic, question, answer } = action;
      if (topic) return expectOne(await tx.update(faqs).set({ question, answer }).where(isAnswer(workspaceId, topic)).returning({ topic: faqs.topic }), "This answer was removed.");
      const taken = await tx.select({ topic: faqs.topic }).from(faqs).where(eq(faqs.workspaceId, workspaceId));
      if (taken.length >= ANSWER_LIMIT) throw new AppError("conflict", `A shop can have ${ANSWER_LIMIT} answers.`);
      await tx.insert(faqs).values({ workspaceId, topic: freeKey(question, taken.map((row) => row.topic)).replaceAll("-", "_"), question, answer });
      return;
    }
    case "remove_answer":
      return expectOne(await tx.delete(faqs).where(isAnswer(workspaceId, action.topic)).returning({ topic: faqs.topic }), "This answer was already removed.");
  }
}

type Key = Pick<typeof products.$inferSelect, "sku" | "name" | "isArchived">;

function loadKeys(tx: Transaction, workspaceId: string): Promise<Key[]> {
  return tx.select({ sku: products.sku, name: products.name, isArchived: products.isArchived }).from(products).where(eq(products.workspaceId, workspaceId));
}

async function addProducts(tx: Transaction, workspaceId: string, added: NewProduct[], keys: Key[]): Promise<void> {
  if (added.length === 0) return;
  if (keys.filter(({ isArchived }) => !isArchived).length + added.length > PRODUCT_LIMIT) throw new AppError("conflict", `A shop can have ${PRODUCT_LIMIT} products.`);
  const taken = keys.map(({ sku }) => sku);
  const rows = added.map((product) => {
    const sku = freeKey(product.name, taken).toUpperCase();
    taken.push(sku);
    return { ...product, workspaceId, sku };
  });
  await tx.insert(products).values(rows);
}

const isProduct = (workspaceId: string, sku: string) => and(eq(products.workspaceId, workspaceId), eq(products.sku, sku), eq(products.isArchived, false));
const isAnswer = (workspaceId: string, topic: string) => and(eq(faqs.workspaceId, workspaceId), eq(faqs.topic, topic));

function expectOne(changed: unknown[], problem: string): void {
  if (changed.length === 0) throw new AppError("not_found", problem);
}

/** A short key the model can repeat without mistakes: "Bánh mì gà" becomes banh-mi-ga, or banh-mi-ga-2 when that is taken. */
export function freeKey(name: string, taken: readonly string[]): string {
  const words = name
    .toLowerCase()
    .replaceAll("đ", "d")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const base = words.join("-").slice(0, 40).replace(/-$/, "") || "item";
  const used = new Set(taken.map((key) => key.toLowerCase().replaceAll("_", "-")));
  let key = base;
  for (let count = 2; used.has(key); count += 1) key = `${base}-${count}`;
  return key;
}

export async function loadTopics(workspaceId: string): Promise<{ topic: string; question: string }[]> {
  return db().select({ topic: faqs.topic, question: faqs.question }).from(faqs).where(eq(faqs.workspaceId, workspaceId)).orderBy(asc(faqs.topic));
}

const SHOWN = 30;

/** Best match first. Words only sort and never hide: the model understands "for the school run" better than a word search does. */
export async function searchProducts(workspaceId: string, { query = "", maxPrice }: { query?: string; maxPrice?: number }) {
  const all = await db()
    .select()
    .from(products)
    .where(and(eq(products.workspaceId, workspaceId), eq(products.isArchived, false), maxPrice === undefined ? undefined : sql`${products.price} <= ${maxPrice}`))
    .orderBy(asc(products.price), asc(products.sku));
  const wanted = wordsOf(query);
  const ranked = all
    .map((product) => {
      const known = wordsOf([product.name, product.summary, ...product.details.map(({ label, value }) => `${label} ${value}`)].join(" "));
      return { product, hits: [...wanted].filter((word) => known.has(word)).length };
    })
    .sort((a, b) => b.hits - a.hits);
  return { found: ranked.slice(0, SHOWN).map(({ product }) => product), more: Math.max(0, all.length - SHOWN) };
}

function wordsOf(value: string): Set<string> {
  return new Set(value.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu));
}
