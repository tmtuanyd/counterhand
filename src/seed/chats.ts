import type { Author, Channel, Handler, LeadFacts, Stage } from "@/domain/types";

/** Invented chats that are already in the inbox when a visitor arrives. Times are minutes before the demo starts. */
export interface SeedChat {
  channel: Channel;
  name: string;
  handler: Handler;
  /** Index in PEOPLE. */
  assignee?: number;
  reason?: string;
  stage: Stage;
  facts: LeadFacts;
  sku?: string;
  isUnread?: boolean;
  followUpsSent?: number;
  booking?: { kind: "visit" | "call"; day: number; hour: number };
  messages: [author: Author, minutesAgo: number, body: string][];
}

const HOURS = 60;
const DAYS = 24 * HOURS;

export const SEED_CHATS: readonly SeedChat[] = [
  {
    channel: "messenger",
    name: "Ruth Okafor",
    handler: "waiting",
    reason: "Wants to return a Breeze bought nine days ago, about 30 km ridden.",
    stage: "contacted",
    facts: {},
    sku: "BREEZE",
    isUnread: true,
    messages: [
      ["customer", 38, "Hello, I bought a Breeze nine days ago and it's too tall for me after all. Can I bring it back?"],
      ["ai", 37, "I'm sorry it doesn't fit. Returns are possible within 14 days with less than 50 km ridden. How far have you ridden it?"],
      ["customer", 31, "About 30 km, and it looks like new"],
      ["ai", 30, "Thank you, that is within the limits. A person in the shop arranges every return, so I'm passing you to them now."],
    ],
  },
  {
    channel: "whatsapp",
    name: "Greg Tanaka",
    handler: "person",
    assignee: 1,
    stage: "qualified",
    facts: { need: "commuting and errands", details: "181 cm tall", budget: 3000, timing: "before March" },
    sku: "HARBOUR",
    isUnread: true,
    messages: [
      ["customer", 5 * HOURS + 10, "Do you have the Harbour in stock? I'm 181 cm and need it for the office and shopping"],
      ["ai", 5 * HOURS + 9, "Yes, the Harbour is in stock at A$2,890, and it fits riders from 160 to 192 cm. It comes with a rack for the shopping. Would you like to try it?"],
      ["customer", 4 * HOURS, "I tried it last week already. Would two bikes for my wife and me be possible with one finance contract?"],
      ["person", 3 * HOURS + 40, "Hi Greg, Jonah here. One contract for two bikes works. I'll need both your names for the credit check."],
      ["customer", 14, "Great. It's Greg and Naomi Tanaka. Can we come by this afternoon?"],
    ],
  },
  {
    channel: "whatsapp",
    name: "Lena Fischer",
    handler: "ai",
    stage: "contacted",
    facts: { need: "small flat, short rides" },
    sku: "FERRY",
    messages: [
      ["customer", 19 * HOURS + 50, "I live on the third floor without a lift. Is the Ferry something I can carry?"],
      ["ai", 19 * HOURS + 49, "The Ferry folds and weighs 17 kg. If you carry it every day, the Breeze is lighter at 15 kg but doesn't fold, and costs A$3,650 instead of A$2,190. How tall are you?"],
    ],
  },
  {
    channel: "instagram",
    name: "marco.bellini",
    handler: "ai",
    stage: "contacted",
    facts: { need: "trails" },
    sku: "DUNE",
    messages: [
      ["customer", 4 * HOURS + 30, "Is the Dune ok for proper rocky trails or more for gravel?"],
      ["ai", 4 * HOURS + 29, "It's built for proper trails: full suspension and a mid-drive motor, with up to 80 km of range. It's on back order at the moment. When would you need it?"],
    ],
  },
  {
    channel: "messenger",
    name: "Sofia Petrou",
    handler: "ai",
    stage: "qualified",
    facts: { need: "school run with one child", details: "166 cm tall", budget: 6000, timing: "this month" },
    sku: "JETTY",
    booking: { kind: "visit", day: 1, hour: 14 },
    messages: [
      ["customer", 22 * HOURS, "Looking for something to take my daughter to school. 166 cm, budget around 6000"],
      ["ai", 22 * HOURS - 1, "The Jetty is made for that. It carries two children on the back, fits riders from 155 to 195 cm and costs A$5,490. Would you like to try it with your daughter?"],
      ["customer", 21 * HOURS, "Yes! Wednesday 2pm?"],
      ["ai", 21 * HOURS - 1, "Booked: a test ride on Wednesday 3 February at 2:00 pm. Please bring a photo ID. We lend helmets, for your daughter too."],
    ],
  },
  {
    channel: "whatsapp",
    name: "Patrick Doyle",
    handler: "person",
    assignee: 2,
    stage: "won",
    facts: { need: "commuting", details: "178 cm tall", budget: 3000 },
    sku: "HARBOUR",
    messages: [
      ["customer", 2 * DAYS, "I'll take the Harbour, delivered please"],
      ["ai", 2 * DAYS - 1, "Your order for one Harbour with delivery comes to A$2,980. A person in the shop confirms it and sends the payment link."],
      ["person", 2 * DAYS - 26, "Hi Patrick, Aisha here. Your order is confirmed and the payment link is in your email. We deliver on Friday."],
      ["customer", DAYS + 5 * HOURS, "Paid. Thank you!"],
      ["person", DAYS + 5 * HOURS - 12, "Got it, thank you. See you on Friday."],
    ],
  },
  {
    channel: "whatsapp",
    name: "Bea Novak",
    handler: "ai",
    stage: "contacted",
    facts: { budget: 2500 },
    sku: "FERRY",
    followUpsSent: 1,
    messages: [
      ["customer", 3 * DAYS + 2 * HOURS, "What's your cheapest bike?"],
      ["ai", 3 * DAYS + 2 * HOURS - 1, "That's the Ferry at A$2,190. It folds, weighs 17 kg and rides up to 45 km on a charge. What would you use it for?"],
      ["automation", 2 * DAYS + 6 * HOURS, "Hi Bea, did you get a chance to think about the Ferry? I'm happy to answer questions or book you a test ride."],
    ],
  },
  {
    channel: "instagram",
    name: "kai_waters",
    handler: "person",
    assignee: 2,
    stage: "lost",
    facts: { need: "trails", budget: 1500 },
    sku: "DUNE",
    messages: [
      ["customer", 3 * DAYS + 5 * HOURS, "any used dunes around 1500?"],
      ["ai", 3 * DAYS + 5 * HOURS - 1, "I don't have information about used bikes, so I'm getting a person from the shop."],
      ["person", 3 * DAYS + 4 * HOURS, "Hi Kai, we don't sell used bikes, sorry. Good luck with the search!"],
    ],
  },
];
