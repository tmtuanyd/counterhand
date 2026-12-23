import { formatMoney } from "@/domain/money";
import { atShopHour } from "@/domain/time";
import type { Channel, Stage } from "@/domain/types";
import type { bookings, contacts, conversations, messages } from "@/server/db/schema";
import { SEED_CHATS, type SeedChat } from "./chats";
import { PRODUCTS, SHOP } from "./shop";

const MINUTE = 60_000;

export interface SeedRows {
  contacts: (typeof contacts.$inferInsert)[];
  conversations: (typeof conversations.$inferInsert)[];
  messages: (typeof messages.$inferInsert)[];
  bookings: (typeof bookings.$inferInsert)[];
}

/** Builds the invented inbox and two weeks of invented history, which the numbers page needs to show anything. */
export function buildSeed(workspaceId: string, personIds: readonly string[], start: Date): SeedRows {
  const rows: SeedRows = { contacts: [], conversations: [], messages: [], bookings: [] };
  // The history comes first: messages are numbered in the order they are stored.
  for (const chat of [...buildHistory(), ...SEED_CHATS]) addChat(rows, chat, { workspaceId, personIds, start });
  return rows;
}

function addChat(rows: SeedRows, chat: SeedChat, { workspaceId, personIds, start }: { workspaceId: string; personIds: readonly string[]; start: Date }): void {
  const contactId = crypto.randomUUID();
  const conversationId = crypto.randomUUID();
  const at = (minutesAgo: number) => new Date(start.getTime() - minutesAgo * MINUTE);
  const last = (test: (isCustomer: boolean) => boolean) => chat.messages.findLast(([author]) => test(author === "customer"));
  const lastInbound = last((isCustomer) => isCustomer);
  const lastOutbound = last((isCustomer) => !isCustomer);
  const first = chat.messages[0];
  const latest = chat.messages.at(-1);
  if (!first || !latest) throw new Error("A chat needs messages");
  const assigneeId = chat.assignee === undefined ? null : (personIds[chat.assignee] ?? null);

  rows.contacts.push({ id: contactId, workspaceId, channel: chat.channel, externalId: `seed-${contactId}`, name: chat.name });
  rows.conversations.push({
    id: conversationId,
    workspaceId,
    contactId,
    channel: chat.channel,
    handler: chat.handler,
    assigneeId,
    handoverReason: chat.reason ?? null,
    isUnread: chat.isUnread ?? false,
    lastInboundAt: lastInbound ? at(lastInbound[1]) : null,
    lastOutboundAt: lastOutbound ? at(lastOutbound[1]) : null,
    lastMessageAt: at(latest[1]),
    lastMessageText: latest[2],
    followUpsSent: chat.followUpsSent ?? 0,
    createdAt: at(first[1]),
    stage: chat.stage,
    stageChangedAt: at(latest[1]),
    facts: chat.facts,
    interestSku: chat.sku ?? null,
    value: PRODUCTS.find(({ sku }) => sku === chat.sku)?.price ?? null,
  });
  for (const [author, minutesAgo, body] of chat.messages) {
    rows.messages.push({
      workspaceId,
      conversationId,
      author,
      personId: author === "person" ? assigneeId : null,
      body,
      isFollowUp: author === "automation",
      status: author === "customer" ? "received" : "read",
      createdAt: at(minutesAgo),
    });
  }
  if (chat.booking) {
    rows.bookings.push({ workspaceId, conversationId, kind: chat.booking.kind, startsAt: atShopHour(start, chat.booking.hour, SHOP.timeZone, chat.booking.day) });
  }
}

const FIRST_NAMES = ["Ava", "Noah", "Mia", "Leo", "Zoe", "Finn", "Ivy", "Omar", "Nina", "Hugo", "Tara", "Eli", "June", "Sami", "Rosa", "Theo", "Lucy", "Arun", "Maeve", "Kofi"];
const LAST_NAMES = ["Walsh", "Kim", "Santos", "Novak", "Hughes", "Rossi", "Mehta", "Clark", "Dunn", "Ito", "Berg", "Farah", "Costa", "Reeve"];
const HISTORY_CHATS = 72;

/** The same numbers for every visitor, from a small seeded generator. */
function buildHistory(): SeedChat[] {
  const random = generator(20270202);
  const pick = <Item>(items: readonly Item[]): Item => {
    const item = items[Math.floor(random() * items.length)];
    if (item === undefined) throw new Error("Nothing to pick from");
    return item;
  };
  return Array.from({ length: HISTORY_CHATS }, (_, index): SeedChat => {
    const channel = pick<Channel>(["whatsapp", "whatsapp", "whatsapp", "instagram", "instagram", "messenger"]);
    const product = pick(PRODUCTS);
    const daysAgo = 1 + (index * 12.2) / HISTORY_CHATS;
    const startsAt = daysAgo * 24 * 60 + random() * 400;
    const needsPerson = random() < 0.3;
    const stage = pick<Stage>(needsPerson ? ["won", "won", "lost", "qualified"] : ["contacted", "contacted", "qualified", "lost", "lost", "won"]);
    const question = pick([
      `Hi, is the ${product.name} still available?`,
      `How far does the ${product.name} go on one charge?`,
      `I'm looking at the ${product.name}. What does it cost?`,
    ]);
    const answer = `The ${product.name} costs ${formatMoney(product.price, SHOP.currency)} and rides up to ${product.details.find(({ label }) => label === "Range")?.value} on a charge. What would you use it for?`;
    const secondsToAnswer = 4 + random() * 9;
    const messages: SeedChat["messages"] = [
      ["customer", startsAt, question],
      ["ai", startsAt - secondsToAnswer / 60, answer],
    ];
    const assignee = needsPerson || stage === "won" ? 1 + Math.floor(random() * 2) : undefined;
    if (assignee !== undefined) {
      const askedAt = startsAt - 6 - random() * 20;
      messages.push(["customer", askedAt, "Could I talk to somebody about the details?"]);
      messages.push(["person", askedAt - (3 + random() * (assignee === 1 ? 45 : 25)), "Of course. When is a good time to call you?"]);
    }
    return {
      channel,
      name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
      handler: assignee === undefined ? "ai" : "person",
      assignee,
      stage,
      facts: {},
      sku: product.sku,
      // Two were sent long ago, so nothing old becomes due when the clock moves.
      followUpsSent: 2,
      messages,
    };
  });
}

/** Mulberry32: a few lines, and good enough for sample data. */
function generator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}
